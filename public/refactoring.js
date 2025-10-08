const ITEM_TYPE_MAP = {
    food: "food",
    electronics: "electronics"
};

function formatCurrency(amount) {
    return `${amount} грн`;
}

class OrderItem {
    #name;
    #basePrice;

    constructor({name, basePrice}) {
        this.#name = name;
        this.#basePrice = basePrice;
    }

    get name() {
        return this.#name;
    }

    get basePrice() {
        return this.#basePrice;
    }

    getFinalPrice() {
        return this.basePrice;
    }

    getReceiptLine() {
        return `${this.name} - ${formatCurrency(this.getFinalPrice())}`;
    }
}

class FoodOrderItem extends OrderItem {
    getFinalPrice() {
        return this.basePrice * 0.9;
    }
}

class ElectronicsOrderItem extends OrderItem {
    getFinalPrice() {
        return this.basePrice * 1.2;
    }
}

class GenericOrderItem extends OrderItem {}

const itemTypeToClass = {
    [ITEM_TYPE_MAP.food]: FoodOrderItem,
    [ITEM_TYPE_MAP.electronics]: ElectronicsOrderItem
};

function createOrderItem(rawItem) {
    const ItemClass = itemTypeToClass[rawItem.type] || GenericOrderItem;
    return new ItemClass({name: rawItem.name, basePrice: rawItem.price});
}

class Order {
    #customerName;
    #items;

    constructor({customerName, items}) {
        this.#customerName = customerName;
        this.#items = items;
    }

    get customerName() {
        return this.#customerName;
    }

    getItems() {
        return [...this.#items];
    }

    calculateTotalAmount() {
        return this.#items.reduce((sum, item) => sum + item.getFinalPrice(), 0);
    }
}

class OrderReceiptPrinter {
    constructor(order) {
        this.order = order;
    }

    printReceipt() {
        console.log(`Замовлення для: ${this.order.customerName}`);
        this.order.getItems().forEach(item => console.log(item.getReceiptLine()));
        console.log(`Загальна сума: ${formatCurrency(this.order.calculateTotalAmount())}`);
    }
}

function createOrder({customerName, rawItems}) {
    const preparedItems = rawItems.map(createOrderItem);
    return new Order({customerName, items: preparedItems});
}

const rawOrderItems = [
    {name: "Хліб", price: 20, type: ITEM_TYPE_MAP.food},
    {name: "Телефон", price: 5000, type: ITEM_TYPE_MAP.electronics},
    {name: "Книга", price: 200, type: "other"}
];

const order = createOrder({customerName: "Олексій", rawItems: rawOrderItems});
const receiptPrinter = new OrderReceiptPrinter(order);
receiptPrinter.printReceipt();
