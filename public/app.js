class User {
    #password;

    constructor({id, name, email, password, warnCount = 0, isMuted = false, mutedUntil = 0}) {
        if (!Number.isFinite(id)) {
            throw new Error("User id must be a finite number.");
        }
        this.id = id;
        this.name = name;
        this.email = email;
        this.#password = password;
        this.warnCount = warnCount;
        this.isMuted = Boolean(isMuted);
        this.mutedUntil = mutedUntil;
    }

    getInfo() {
        return {id: this.id, name: this.name, email: this.email, role: this.getRole()};
    }

    getRole() {
        return this.constructor.name;
    }

    checkPassword(input) {
        return input === this.#password;
    }

    setPassword(newPass) {
        this.#password = newPass;
    }

    toPlainObject() {
        return {
            id: this.id,
            name: this.name,
            email: this.email,
            password: this.#password,
            warnCount: this.warnCount,
            isMuted: this.isMuted,
            mutedUntil: this.mutedUntil,
            role: this.getRole()
        };
    }
}

class Admin extends User {
    #canTouch(user) {
        return !(user instanceof Admin) && !(user instanceof SuperAdmin);
    }

    deleteUser(user) {
        if (!this.#canTouch(user)) {
            alert("Відхилено: не можна видалити Admin або SuperAdmin.");
            return;
        }
        const removed = UserDataBase.getInstance().DeleteUser({id: user.id});
        if (removed) {
            renderTable();
        } else {
            alert("Користувача не знайдено.");
        }
    }

    resetPassword(user, newPassword) {
        if (!this.#canTouch(user)) {
            alert("Відхилено: не можна змінити пароль Admin/SuperAdmin.");
            return;
        }
        user.setPassword(newPassword);
        UserDataBase.getInstance().PersistState();
        alert(`Пароль користувача ${user.name} змінено.`);
    }
}

class Moderator extends User {
    #canTouch(user) {
        return !(user instanceof Admin) && !(user instanceof SuperAdmin) && !(user instanceof Moderator);
    }

    warnUser(user) {
        if (!this.#canTouch(user)) {
            alert("Відхилено: немає прав для попередження цього користувача.");
            return;
        }
        user.warnCount += 1;
        UserDataBase.getInstance().PersistState();
        alert(`Користувачеві ${user.name} винесено попередження (${user.warnCount}).`);
        renderTable();
    }

    muteUser(user, durationMs) {
        if (!this.#canTouch(user)) {
            alert("Відхилено: немає прав для м'юту цього користувача.");
            return;
        }
        user.isMuted = true;
        user.mutedUntil = Date.now() + durationMs;
        UserDataBase.getInstance().PersistState();
        alert(`Користувача ${user.name} зам'ючено на ${Math.round(durationMs / 1000)} сек.`);
        renderTable();

        setTimeout(() => {
            user.isMuted = false;
            user.mutedUntil = 0;
            UserDataBase.getInstance().PersistState();
            renderTable();
        }, durationMs);
    }
}

class SuperAdmin extends Admin {
    createAdmin(name, email, password) {
        return UserDataBase.getInstance().CreateUser({name, email, password, role: "Admin"});
    }

    deleteAdmin(user) {
        if (user instanceof Admin) {
            const removed = UserDataBase.getInstance().DeleteUser({id: user.id});
            if (removed) {
                alert(`Адміна ${user.name} видалено.`);
                renderTable();
            }
        } else if (user instanceof SuperAdmin) {
            alert("Не можна видалити SuperAdmin.");
        } else {
            alert("Це не Admin.");
        }
    }
}

class UserDataBase {
    static #instance = null;
    static STORAGE_KEY = "patterns_lb_2/users";
    static NEXT_ID_KEY = "patterns_lb_2/nextId";

    constructor(storage) {
        if (UserDataBase.#instance) {
            return UserDataBase.#instance;
        }

        this.storage = storage || (typeof window !== "undefined" ? window.localStorage : null);
        if (!this.storage) {
            throw new Error("LocalStorage is not available.");
        }

        this.users = [];
        this.nextId = 1;

        this.#loadFromStorage();

        UserDataBase.#instance = this;
    }

    static getInstance() {
        if (!UserDataBase.#instance) {
            UserDataBase.#instance = new UserDataBase();
        }
        return UserDataBase.#instance;
    }

    CreateUser({name, email, password, role = "User"}) {
        const id = this.#allocateId();
        const template = {
            id,
            name,
            email,
            password,
            warnCount: 0,
            isMuted: false,
            mutedUntil: 0,
            role
        };
        const instance = this.#hydrate(template);
        if (!instance) {
            throw new Error("Failed to create user instance.");
        }
        this.users.push(instance);
        this.#saveToStorage();
        return instance;
    }

    DeleteUser(criteria) {
        const targetUsers = this.SearchUser(criteria);
        if (!targetUsers.length) {
            return false;
        }

        let removed = false;
        targetUsers.forEach(user => {
            const index = this.users.findIndex(u => u.id === user.id);
            if (index !== -1) {
                this.users.splice(index, 1);
                removed = true;
            }
        });

        if (removed) {
            this.#saveToStorage();
        }
        return removed;
    }

    DeleteAllUsers(criteria) {
        const predicate = this.#criteriaToPredicate(criteria);
        let removed = false;
        for (let i = this.users.length - 1; i >= 0; i -= 1) {
            if (predicate(this.users[i])) {
                this.users.splice(i, 1);
                removed = true;
            }
        }
        if (removed) {
            this.#saveToStorage();
        }
        return removed;
    }

    SearchUser(criteria) {
        const predicate = this.#criteriaToPredicate(criteria);
        return this.users.filter(predicate);
    }

    PersistState() {
        this.#saveToStorage();
    }

    getUsers() {
        return this.users;
    }

    #loadFromStorage() {
        const storedUsers = this.storage.getItem(UserDataBase.STORAGE_KEY);
        const storedNextId = this.storage.getItem(UserDataBase.NEXT_ID_KEY);

        if (storedNextId) {
            const parsed = Number(storedNextId);
            if (Number.isFinite(parsed) && parsed > 0) {
                this.nextId = parsed;
            }
        }

        if (!storedUsers) {
            return;
        }

        try {
            const parsedUsers = JSON.parse(storedUsers);
            if (Array.isArray(parsedUsers)) {
                parsedUsers.forEach(rawUser => {
                    const instance = this.#hydrate(rawUser);
                    if (instance) {
                        this.users.push(instance);
                    }
                });
                if (!storedNextId) {
                    const maxId = this.users.reduce((max, user) => Math.max(max, user.id), 0);
                    this.nextId = maxId + 1;
                }
            }
        } catch (error) {
            console.warn("Не вдалося завантажити користувачів з LocalStorage:", error);
        }
    }

    #saveToStorage() {
        const payload = this.users.map(user => user.toPlainObject());
        this.storage.setItem(UserDataBase.STORAGE_KEY, JSON.stringify(payload));
        this.storage.setItem(UserDataBase.NEXT_ID_KEY, String(this.nextId));
    }

    #allocateId() {
        const id = this.nextId;
        this.nextId += 1;
        return id;
    }

    #criteriaToPredicate(criteria) {
        if (typeof criteria === "function") {
            return criteria;
        }

        const normalized = criteria && typeof criteria === "object" ? criteria : {};
        const entries = Object.entries(normalized).filter(([, value]) => value !== undefined && value !== null);
        if (!entries.length) {
            return () => true;
        }

        return (user) => entries.every(([key, expected]) => {
            switch (key) {
                case "id":
                    return user.id === Number(expected);
                case "name":
                case "email":
                    return user[key] === expected;
                case "role":
                    return user.getRole() === expected;
                case "warnCount":
                    return user.warnCount === Number(expected);
                case "isMuted":
                    return Boolean(user.isMuted) === Boolean(expected);
                default:
                    return false;
            }
        });
    }

    #hydrate(rawUser) {
        if (!rawUser || typeof rawUser !== "object") {
            return null;
        }
        const baseData = {
            id: rawUser.id,
            name: rawUser.name,
            email: rawUser.email,
            password: rawUser.password,
            warnCount: rawUser.warnCount ?? 0,
            isMuted: rawUser.isMuted ?? false,
            mutedUntil: rawUser.mutedUntil ?? 0
        };

        switch (rawUser.role) {
            case "Admin":
                return new Admin(baseData);
            case "Moderator":
                return new Moderator(baseData);
            case "SuperAdmin":
                return new SuperAdmin(baseData);
            default:
                return new User(baseData);
        }
    }
}

const byId = (id) => document.getElementById(id);

function isMutedNow(u) {
    return Boolean(u.isMuted && u.mutedUntil && u.mutedUntil > Date.now());
}

const userDB = UserDataBase.getInstance();

function renderTable() {
    const tbody = byId("usersTableBody");
    if (!tbody) return;
    tbody.innerHTML = "";

    userDB.getUsers().forEach(user => {
        const tr = document.createElement("tr");

        const mutedText = isMutedNow(user)
            ? `Так (до ${new Date(user.mutedUntil).toLocaleTimeString()})`
            : "Ні";

        tr.innerHTML = `
      <td>${user.id}</td>
      <td><span class="role">${user.getRole()}</span></td>
      <td>${user.name}</td>
      <td>${user.email}</td>
      <td>${user.warnCount}</td>
      <td>${mutedText}</td>
      <td><div class="actions"></div></td>
    `;

        const actions = tr.querySelector(".actions");

        addBtn(actions, "Info", "btn-ghost", () => {
            if (isMutedNow(user)) {
                alert("Вас зам'ючено. Дія недоступна.");
                return;
            }
            const info = user.getInfo();
            alert(`ID: ${info.id}\nName: ${info.name}\nEmail: ${info.email}\nRole: ${info.role}`);
        });

        addBtn(actions, "Check PW", "btn-ghost", () => {
            if (isMutedNow(user)) {
                alert("Вас зам'ючено. Дія недоступна.");
                return;
            }
            const input = prompt("Введіть пароль для перевірки:");
            if (input !== null) {
                alert(user.checkPassword(input) ? "Пароль вірний" : "Пароль хибний");
            }
        });

        if (user instanceof Admin) {
            addBtn(actions, "Delete user", "btn-danger", () => {
                if (isMutedNow(user)) {
                    alert("Вас зам'ючено. Дія недоступна.");
                    return;
                }
                const idStr = prompt("ID користувача для видалення:");
                const target = findUserById(idStr);
                if (target) user.deleteUser(target);
                else alert("Користувача не знайдено.");
            });

            addBtn(actions, "Reset PW", "btn-warn", () => {
                if (isMutedNow(user)) {
                    alert("Вас зам'ючено. Дія недоступна.");
                    return;
                }
                const idStr = prompt("ID користувача для зміни пароля:");
                const target = findUserById(idStr);
                if (target) {
                    const np = prompt("Новий пароль:");
                    if (np) user.resetPassword(target, np);
                } else {
                    alert("Користувача не знайдено.");
                }
            });
        }

        if (user instanceof Moderator) {
            addBtn(actions, "Warn", "btn-warn", () => {
                if (isMutedNow(user)) {
                    alert("Вас зам'ючено. Дія недоступна.");
                    return;
                }
                const idStr = prompt("ID користувача для попередження:");
                const target = findUserById(idStr);
                if (target) user.warnUser(target);
                else alert("Користувача не знайдено.");
            });

            addBtn(actions, "Mute 60s", "btn-warn", () => {
                if (isMutedNow(user)) {
                    alert("Вас зам'ючено. Дія недоступна.");
                    return;
                }
                const idStr = prompt("ID користувача для м'юту:");
                const target = findUserById(idStr);
                if (target) user.muteUser(target, 60_000);
                else alert("Користувача не знайдено.");
            });
        }

        if (user instanceof SuperAdmin) {
            addBtn(actions, "Create Admin", "btn-primary", () => {
                if (isMutedNow(user)) {
                    alert("Вас зам'ючено. Дія недоступна.");
                    return;
                }
                const name = prompt("Ім’я нового Admin:");
                if (!name) return;
                const email = prompt("Email нового Admin:");
                if (!email) return;
                const pw = prompt("Пароль нового Admin:");
                if (!pw) return;
                user.createAdmin(name, email, pw);
                renderTable();
            });

            addBtn(actions, "Delete Admin", "btn-danger", () => {
                if (isMutedNow(user)) {
                    alert("Вас зам'ючено. Дія недоступна.");
                    return;
                }
                const idStr = prompt("ID Admin для видалення:");
                const target = findUserById(idStr);
                if (target) user.deleteAdmin(target);
                else alert("Користувача не знайдено.");
            });
        }

        if (isMutedNow(user)) {
            actions.querySelectorAll("button").forEach(btn => {
                btn.disabled = true;
                btn.title = "Користувача зам'ючено";
            });
        }

        tbody.appendChild(tr);
    });
}

function addBtn(parent, text, cls, onClick) {
    const b = document.createElement("button");
    b.textContent = text;
    b.className = `btn ${cls}`;
    b.addEventListener("click", onClick);
    parent.appendChild(b);
}

function findUserById(idStr) {
    const id = Number(idStr);
    if (!Number.isFinite(id)) return null;
    const [user] = userDB.SearchUser({id});
    return user || null;
}

function onCreateUserSubmit(e) {
    e.preventDefault();
    const name = byId("name").value.trim();
    const email = byId("email").value.trim();
    const password = byId("password").value;
    const role = byId("role").value;

    if (!name || !email || !password) {
        alert("Заповніть всі поля.");
        return;
    }

    userDB.CreateUser({name, email, password, role});

    e.target.reset();
    renderTable();
}

function init() {
    const form = byId("createUserForm");
    if (form) form.addEventListener("submit", onCreateUserSubmit);
    renderTable();
    setInterval(() => {
        if (userDB.getUsers().some(isMutedNow)) renderTable();
    }, 1000);
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
} else {
    init();
}
