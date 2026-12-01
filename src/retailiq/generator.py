"""Simulated retail source systems: POS, e-commerce, inventory and master data.

Output is deterministic for a given configuration. Each monthly batch gets a manifest.json with
the totals of the clean records and the number of injected defects, which the tests use to prove
that the warehouse figures are exact. Money is Philippine pesos, held in integer centavos.
"""

import csv
import json
import logging
import math
import random
from bisect import bisect_right
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from itertools import accumulate
from pathlib import Path

log = logging.getLogger(__name__)

ONLINE_STORE = "ONLINE"

STORES = [
    ("S01", "RetailIQ Northgate", "Northgate", "North"),
    ("S02", "RetailIQ Pinecrest", "Pinecrest", "North"),
    ("S03", "RetailIQ Harbour Point", "Harbour Point", "South"),
    ("S04", "RetailIQ Southfield", "Southfield", "South"),
    ("S05", "RetailIQ Eastwood", "Eastwood", "East"),
    ("S06", "RetailIQ Riverside", "Riverside", "East"),
    ("S07", "RetailIQ Westbridge", "Westbridge", "West"),
    ("S08", "RetailIQ Lakeview", "Lakeview", "West"),
]

# category -> (price range in centavos, return probability, {subcategory: product nouns})
PRICE_STEP = 500  # shelf prices move in steps of PHP 5
CATALOG = {
    "Electronics": ((75_000, 1_100_000), 0.05, {
        "Audio": ["Wireless Earbuds", "Bluetooth Speaker", "Headphones", "Soundbar"],
        "Accessories": ["USB-C Charger", "Power Bank", "Laptop Stand", "Webcam"],
        "Wearables": ["Fitness Band", "Smart Watch", "Sleep Tracker"],
    }),
    "Home & Kitchen": ((40_000, 600_000), 0.035, {
        "Cookware": ["Frying Pan", "Stock Pot", "Knife Set", "Baking Tray"],
        "Storage": ["Food Containers", "Shelf Organizer", "Laundry Basket"],
        "Appliances": ["Electric Kettle", "Blender", "Toaster", "Rice Cooker"],
    }),
    "Apparel": ((45_000, 450_000), 0.09, {
        "Tops": ["Cotton T-Shirt", "Hoodie", "Oxford Shirt", "Rain Jacket"],
        "Bottoms": ["Chino Trousers", "Denim Jeans", "Running Shorts"],
        "Footwear": ["Sneakers", "Sandals", "Walking Boots"],
    }),
    "Grocery": ((7_500, 90_000), 0.008, {
        "Beverages": ["Ground Coffee", "Green Tea", "Fruit Juice", "Sparkling Water"],
        "Snacks": ["Trail Mix", "Dark Chocolate", "Crackers"],
        "Pantry": ["Olive Oil", "Pasta", "Granola", "Honey"],
    }),
    "Health & Beauty": ((17_500, 225_000), 0.025, {
        "Skincare": ["Face Cleanser", "Moisturizer", "Sunscreen", "Lip Balm"],
        "Personal Care": ["Shampoo", "Electric Toothbrush", "Body Wash"],
    }),
    "Sports & Outdoors": ((35_000, 750_000), 0.04, {
        "Fitness": ["Yoga Mat", "Dumbbell Pair", "Resistance Bands", "Jump Rope"],
        "Camping": ["Dome Tent", "Sleeping Bag", "Camp Lantern", "Water Bottle"],
    }),
}

BRANDS = ["Aster", "Brightline", "Cedar", "Harbor", "Kestrel", "Lumen", "Meridian", "Northfield"]
FIRST_NAMES = [
    "Alex", "Amara", "Andre", "Bea", "Carlos", "Chen", "Dana", "Elena", "Farah", "Gabriel",
    "Hana", "Ibrahim", "Jasmine", "Jonah", "Kai", "Lara", "Liam", "Mei", "Miguel", "Nadia",
    "Noor", "Omar", "Paolo", "Priya", "Quinn", "Rafael", "Sofia", "Tariq", "Uma", "Victor",
    "Wen", "Yara", "Zane", "Ines", "Mateo", "Aiko",
]
LAST_NAMES = [
    "Adeyemi", "Bautista", "Brown", "Castillo", "Chua", "Dela Cruz", "Evans", "Fernandez",
    "Garcia", "Haddad", "Ito", "Jensen", "Kapoor", "Kim", "Lim", "Mendoza", "Nguyen", "Okafor",
    "Patel", "Quizon", "Reyes", "Santos", "Silva", "Smith", "Tanaka", "Torres", "Usman",
    "Villanueva", "Wong", "Yusuf", "Zhang", "Novak",
]
RETURN_REASONS = ["Defective", "Wrong item", "Changed mind", "Size or fit", "Damaged in delivery"]
MONTH_DEMAND = [0.85, 0.85, 0.95, 0.95, 1.0, 1.0, 0.95, 1.0, 0.95, 1.05, 1.25, 1.45]

POS_METHODS = (["Cash", "Credit Card", "Debit Card", "E-Wallet"], [40, 30, 20, 10])
ECOMMERCE_METHODS = (["credit_card", "e_wallet", "bank_transfer"], [55, 30, 15])

DEFECT_RATES = {
    "duplicate": 0.003,
    "invalid_quantity": 0.002,
    "unknown_product": 0.001,
    "invalid_timestamp": 0.001,
}

SALES_COLUMNS = ["receipt_no", "line_no", "sold_at", "store_code", "cashier_code",
                 "customer_code", "sku", "qty", "unit_price", "discount"]
PAYMENT_COLUMNS = ["payment_no", "receipt_no", "paid_at", "method", "amount"]
RETURN_COLUMNS = ["return_no", "receipt_no", "line_no", "returned_at", "qty",
                  "refund_amount", "reason"]
INVENTORY_COLUMNS = ["snapshot_date", "store_code", "sku", "on_hand", "reorder_point"]


@dataclass(frozen=True)
class GeneratorConfig:
    end_month: date = date(2026, 11, 1)
    months: int = 24
    daily_transactions: int = 12
    customers: int = 2500
    seed: int = 42


@dataclass(frozen=True)
class PendingReturn:
    channel: str
    transaction_id: str
    line_number: int
    returned_at: datetime
    quantity: int
    refund_cents: int
    reason: str


def money(cents: int) -> str:
    return f"{cents // 100}.{cents % 100:02d}"


def month_starts(end_month: date, count: int) -> list[date]:
    index = end_month.year * 12 + end_month.month - 1
    return [date((index - back) // 12, (index - back) % 12 + 1, 1)
            for back in range(count - 1, -1, -1)]


def _next_month(month: date) -> date:
    return month_starts(month + timedelta(days=31), 1)[0]


def _stamp(moment: datetime) -> str:
    return moment.strftime("%Y-%m-%d %H:%M:%S")


def generate(landing_dir: Path, config: GeneratorConfig) -> None:
    """Write one folder per month under landing_dir. Refuses to mix with existing files."""
    if config.months < 1 or config.daily_transactions < 1 or config.customers < 1:
        raise ValueError("months, daily_transactions and customers must be positive")
    if landing_dir.exists() and any(landing_dir.iterdir()):
        raise FileExistsError(f"{landing_dir} is not empty; choose another folder or remove it")
    _Simulation(config).run(landing_dir)


class _Simulation:
    def __init__(self, config: GeneratorConfig) -> None:
        self.config = config
        self.random = random.Random(config.seed)
        self.months = month_starts(config.end_month, config.months)
        self.end_date = _next_month(self.months[-1]) - timedelta(days=1)
        self.sequence = Counter()
        self.pending_returns: dict[date, list[PendingReturn]] = defaultdict(list)
        self.stores = self._create_stores()
        self.products = self._create_products()
        self.customers = self._create_customers()
        self.employees = self._create_employees()
        self.product_weights = list(accumulate(p["popularity"] for p in self.products))
        self.customer_weights = list(accumulate(c["loyalty"] for c in self.customers))
        self.signup_dates = [c["signup_date"] for c in self.customers]
        self.stock, self.reorder_points = self._create_stock()
        self.deliveries: dict[date, list[tuple[str, str, int]]] = defaultdict(list)
        self.awaiting_delivery: set[tuple[str, str]] = set()

    # Master data -------------------------------------------------------------------------

    def _create_stores(self) -> list[dict]:
        opened = self.months[0] - timedelta(days=900)
        stores = [
            {"store_code": code, "store_name": name, "city": city, "region": region,
             "store_type": "Physical", "opened_date": opened,
             "updated_at": datetime.combine(opened, time()),
             "demand": self.random.uniform(0.7, 1.4)}
            for code, name, city, region in STORES
        ]
        stores.append({"store_code": ONLINE_STORE, "store_name": "RetailIQ Online",
                       "city": "Online", "region": "Online", "store_type": "Online",
                       "opened_date": opened, "updated_at": datetime.combine(opened, time()),
                       "demand": 1.6})
        return stores

    def _create_products(self) -> list[dict]:
        created = datetime.combine(self.months[0] - timedelta(days=30), time())
        products = []
        for category, ((low, high), return_rate, subcategories) in CATALOG.items():
            for subcategory, nouns in subcategories.items():
                for noun in nouns:
                    brand = self.random.choice(BRANDS)
                    price = self.random.randrange(low, high, PRICE_STEP)
                    products.append({
                        "sku": f"SKU-{len(products) + 1:04d}",
                        "product_name": f"{brand} {noun}", "category": category,
                        "subcategory": subcategory, "brand": brand, "price": price,
                        "cost": round(price * self.random.uniform(0.55, 0.75)),
                        "updated_at": created, "return_rate": return_rate,
                    })
        ranks = list(range(1, len(products) + 1))
        self.random.shuffle(ranks)
        for product, rank in zip(products, ranks):
            product["popularity"] = rank ** -0.8
        return products

    def _create_customers(self) -> list[dict]:
        first, span = self.months[0], (self.end_date - self.months[0]).days
        signups = sorted(
            first - timedelta(days=self.random.randrange(1, 700))
            if self.random.random() < 0.6
            else first + timedelta(days=self.random.randrange(span + 1))
            for _ in range(self.config.customers)
        )
        customers = []
        for number, signup in enumerate(signups, start=1):
            given = self.random.choice(FIRST_NAMES)
            family = self.random.choice(LAST_NAMES)
            home = self.random.choice(STORES)
            handle = f"{given}.{family}{number}".replace(" ", "").lower()
            separator = "[at]" if self.random.random() < 0.01 else "@"
            customers.append({
                "customer_code": f"C{number:05d}", "first_name": given, "last_name": family,
                "email": f"{handle}{separator}example.com", "city": home[2], "region": home[3],
                "signup_date": signup, "updated_at": datetime.combine(signup, time()),
                "loyalty": self.random.paretovariate(1.4),
            })
        return customers

    def _create_employees(self) -> list[dict]:
        employees = []
        for store_code, *_ in STORES:
            for position in range(6):
                hired = self.months[0] - timedelta(days=self.random.randrange(60, 800))
                employees.append({
                    "employee_code": f"E{len(employees) + 1:04d}",
                    "full_name": f"{self.random.choice(FIRST_NAMES)} "
                                 f"{self.random.choice(LAST_NAMES)}",
                    "job_title": "Store Manager" if position == 0 else "Sales Associate",
                    "store_code": store_code, "hire_date": hired,
                    "updated_at": datetime.combine(hired, time()),
                })
        return employees

    def _create_stock(self) -> tuple[dict, dict]:
        stock, reorder_points = {}, {}
        total_weight = self.product_weights[-1]
        for store in self.stores:
            for product in self.products:
                key = (store["store_code"], product["sku"])
                weekly_units = (7 * self.config.daily_transactions * store["demand"] * 2.3
                                * product["popularity"] / total_weight)
                reorder_points[key] = math.ceil(weekly_units * 1.2) + 3
                stock[key] = reorder_points[key] * 4
        return stock, reorder_points

    def _apply_master_changes(self, month: date) -> None:
        """Change a few records at the start of a month; these drive SCD Type 2 history."""
        changed_at = datetime.combine(month, time())
        repriced = self.random.sample(self.products, max(1, len(self.products) // 25))
        for product in repriced:
            factor = self.random.choice([-1, 1]) * self.random.uniform(0.03, 0.10)
            product["price"] = round(product["price"] * (1 + factor) / 100) * 100
            product["cost"] = round(product["cost"] * (1 + factor))
            product["updated_at"] = changed_at

        settled = [c for c in self.customers if c["signup_date"] < month]
        for customer in self.random.sample(settled, len(settled) // 200):
            home = self.random.choice([s for s in STORES if s[2] != customer["city"]])
            customer.update(city=home[2], region=home[3], updated_at=changed_at)

        if self.months.index(month) % 3 == 0:
            associate = self.random.choice(
                [e for e in self.employees if e["job_title"] == "Sales Associate"])
            others = [s[0] for s in STORES if s[0] != associate["store_code"]]
            associate.update(store_code=self.random.choice(others), updated_at=changed_at)

    # Monthly batches ---------------------------------------------------------------------

    def run(self, landing_dir: Path) -> None:
        for index, month in enumerate(self.months):
            if index:
                self._apply_master_changes(month)
            self._write_month(landing_dir / f"{month:%Y-%m}", month, index)
            log.info("Generated batch %s", f"{month:%Y-%m}")

    def _write_month(self, batch_dir: Path, month: date, month_index: int) -> None:
        sales, payments, orders, inventory = [], [], [], []
        totals = Counter()
        day = month
        while day.month == month.month:
            self._receive_deliveries(day)
            if day.weekday() == 0:
                inventory.extend(self._take_snapshot(day))
            self._simulate_day(day, month_index, sales, payments, orders, totals)
            day += timedelta(days=1)

        pos_returns, online_returns = self._write_returns(month, totals)
        totals["inventory_rows"] = len(inventory)
        defects = self._inject_sales_defects(sales)

        month_end = day - timedelta(days=1)
        self._write_master(batch_dir / "master", month_end)
        _write_csv(batch_dir / "pos" / "sales.csv", SALES_COLUMNS, sales)
        _write_csv(batch_dir / "pos" / "payments.csv", PAYMENT_COLUMNS, payments)
        _write_csv(batch_dir / "pos" / "returns.csv", RETURN_COLUMNS, pos_returns)
        _write_json_lines(batch_dir / "ecommerce" / "orders.jsonl", orders)
        _write_json_lines(batch_dir / "ecommerce" / "returns.jsonl", online_returns)
        _write_csv(batch_dir / "inventory" / "stock_snapshots.csv", INVENTORY_COLUMNS, inventory)
        manifest = {"clean": dict(totals), "rejects": defects}
        (batch_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    def _simulate_day(self, day, month_index, sales, payments, orders, totals) -> None:
        eligible = bisect_right(self.signup_dates, day)
        growth = 1 + 0.12 * month_index / 12
        for store in self.stores:
            online = store["store_code"] == ONLINE_STORE
            weekend = 1.0 if online or day.weekday() < 5 else 1.35
            expected = (self.config.daily_transactions * store["demand"] * weekend * growth
                        * MONTH_DEMAND[day.month - 1] * self.random.uniform(0.85, 1.15))
            cashiers = [e["employee_code"] for e in self.employees
                        if e["store_code"] == store["store_code"]]
            for _ in range(round(expected)):
                opening, closing = (0, 86_399) if online else (9 * 3600, 21 * 3600)
                moment = datetime.combine(day, time()) + timedelta(
                    seconds=self.random.randint(opening, closing))
                customer = ""
                if eligible and (online or self.random.random() < 0.45):
                    customer = self._pick_customer(eligible)
                if online:
                    if customer:
                        orders.append(self._online_order(moment, customer, totals))
                else:
                    self._store_receipt(
                        moment, store["store_code"], self.random.choice(cashiers), customer,
                        sales, payments, totals)

    def _pick_customer(self, eligible: int) -> str:
        """Weighted choice among customers who had signed up by the sale date."""
        target = self.random.random() * self.customer_weights[eligible - 1]
        index = bisect_right(self.customer_weights, target, 0, eligible - 1)
        return self.customers[index]["customer_code"]

    def _basket(self, store_code: str) -> list[dict]:
        size = self.random.choices([1, 2, 3, 4], [50, 30, 15, 5])[0]
        picked = {}
        while len(picked) < size:
            product = self.random.choices(self.products, cum_weights=self.product_weights)[0]
            picked[product["sku"]] = product
        lines = []
        for number, product in enumerate(picked.values(), start=1):
            quantity = self.random.choices([1, 2, 3], [75, 18, 7])[0]
            gross = quantity * product["price"]
            percent = self.random.choice([5, 10, 15, 20]) if self.random.random() < 0.15 else 0
            discount = gross * percent // 100
            key = (store_code, product["sku"])
            self.stock[key] = max(0, self.stock[key] - quantity)
            lines.append({"number": number, "product": product, "quantity": quantity,
                          "discount": discount, "net": gross - discount})
        return lines

    def _record_sale(self, channel, transaction_id, moment, lines, totals) -> int:
        for line in lines:
            totals["sales_lines"] += 1
            totals["net_sales_cents"] += line["net"]
            self._schedule_return(channel, transaction_id, moment, line)
        return sum(line["net"] for line in lines)

    def _schedule_return(self, channel, transaction_id, moment, line) -> None:
        if self.random.random() >= line["product"]["return_rate"]:
            return
        returned_at = moment + timedelta(days=self.random.randint(1, 30))
        if returned_at.date() > self.end_date:
            return
        quantity = self.random.randint(1, line["quantity"])
        self.pending_returns[returned_at.date().replace(day=1)].append(PendingReturn(
            channel, transaction_id, line["number"], returned_at, quantity,
            line["net"] * quantity // line["quantity"], self.random.choice(RETURN_REASONS)))

    def _split_payment(self, total: int) -> list[int]:
        if total > 1000 and self.random.random() < 0.08:
            first = self.random.randrange(100, total - 100)
            return [first, total - first]
        return [total]

    def _store_receipt(self, moment, store_code, cashier, customer, sales, payments, totals):
        self.sequence["receipt"] += 1
        receipt = f"R{store_code}-{self.sequence['receipt']:07d}"
        lines = self._basket(store_code)
        for line in lines:
            sku = line["product"]["sku"]
            # Untidy but valid codes that silver must standardise.
            if self.random.random() < 0.02:
                sku = f" {sku.lower()} "
            sales.append([
                receipt, line["number"], _stamp(moment), store_code, cashier, customer, sku,
                line["quantity"], money(line["product"]["price"]), money(line["discount"])])
        total = self._record_sale("POS", receipt, moment, lines, totals)
        for amount in self._split_payment(total):
            self.sequence["payment"] += 1
            method = self.random.choices(*POS_METHODS)[0]
            if self.random.random() < 0.05:
                method = method.upper()
            payments.append([f"P{self.sequence['payment']:07d}", receipt, _stamp(moment),
                             method, money(amount)])
            totals["payments"] += 1
            totals["payment_cents"] += amount

    def _online_order(self, moment, customer, totals) -> dict:
        self.sequence["order"] += 1
        order_id = f"WEB-{self.sequence['order']:07d}"
        lines = self._basket(ONLINE_STORE)
        total = self._record_sale("ECOM", order_id, moment, lines, totals)
        self.sequence["payment"] += 1
        totals["payments"] += 1
        totals["payment_cents"] += total
        return {
            "order_id": order_id, "ordered_at": _stamp(moment), "customer_id": customer,
            "lines": [{"line": line["number"], "sku": line["product"]["sku"],
                       "quantity": line["quantity"],
                       "unit_price": money(line["product"]["price"]),
                       "discount": money(line["discount"])} for line in lines],
            "payments": [{"payment_id": f"W{self.sequence['payment']:07d}",
                          "method": self.random.choices(*ECOMMERCE_METHODS)[0],
                          "amount": money(total), "paid_at": _stamp(moment)}],
        }

    def _write_returns(self, month: date, totals: Counter) -> tuple[list, list]:
        in_store, online = [], []
        for item in sorted(self.pending_returns.pop(month, []), key=lambda r: r.returned_at):
            self.sequence["return"] += 1
            totals["returns"] += 1
            totals["refund_cents"] += item.refund_cents
            if item.channel == "POS":
                in_store.append([
                    f"RT-{self.sequence['return']:07d}", item.transaction_id, item.line_number,
                    _stamp(item.returned_at), item.quantity, money(item.refund_cents),
                    item.reason])
            else:
                online.append({
                    "return_id": f"WRT-{self.sequence['return']:07d}",
                    "order_id": item.transaction_id, "line": item.line_number,
                    "returned_at": _stamp(item.returned_at), "quantity": item.quantity,
                    "refund": money(item.refund_cents), "reason": item.reason})
        return in_store, online

    def _take_snapshot(self, day: date) -> list[list]:
        rows = []
        for (store_code, sku), on_hand in self.stock.items():
            reorder_point = self.reorder_points[store_code, sku]
            rows.append([day.isoformat(), store_code, sku, on_hand, reorder_point])
            key = (store_code, sku)
            if on_hand <= reorder_point and key not in self.awaiting_delivery:
                delay = 21 if self.random.random() < 0.08 else 7
                self.deliveries[day + timedelta(days=delay)].append(
                    (store_code, sku, reorder_point * 3))
                self.awaiting_delivery.add(key)
        return rows

    def _receive_deliveries(self, day: date) -> None:
        for store_code, sku, quantity in self.deliveries.pop(day, []):
            self.stock[store_code, sku] += quantity
            self.awaiting_delivery.discard((store_code, sku))

    def _inject_sales_defects(self, sales: list[list]) -> dict[str, int]:
        """Append bad POS rows. Clean rows are untouched, so clean totals stay exact."""
        clean = list(sales)
        if not clean:
            return {}
        line_column = SALES_COLUMNS.index("line_no")
        injected = {}
        for reason, rate in DEFECT_RATES.items():
            injected[reason] = min(len(clean), max(1, round(len(clean) * rate)))
            for source in self.random.sample(clean, injected[reason]):
                row = list(source)
                if reason != "duplicate":
                    self.sequence["bad_line"] += 1
                    row[line_column] = 1000 + self.sequence["bad_line"]
                if reason == "invalid_quantity":
                    row[SALES_COLUMNS.index("qty")] = self.random.choice(["0", "-2"])
                elif reason == "unknown_product":
                    row[SALES_COLUMNS.index("sku")] = "SKU-9999"
                elif reason == "invalid_timestamp":
                    row[SALES_COLUMNS.index("sold_at")] = "2026-13-45 99:00:00"
                sales.insert(self.random.randrange(len(sales) + 1), row)
        return injected

    def _write_master(self, folder: Path, as_of: date) -> None:
        """Full snapshot of master data as it stands at the end of the batch."""
        products = []
        for p in self.products:
            category = p["category"]
            if self.random.random() < 0.05:
                category = f"  {category.upper()} "
            products.append([p["sku"], p["product_name"], category, p["subcategory"], p["brand"],
                             money(p["price"]), money(p["cost"]), _stamp(p["updated_at"])])
        _write_csv(folder / "products.csv",
                   ["sku", "product_name", "category", "subcategory", "brand", "unit_price",
                    "unit_cost", "updated_at"], products)
        _write_records(folder / "customers.csv",
                       ["customer_code", "first_name", "last_name", "email", "city", "region",
                        "signup_date", "updated_at"],
                       [c for c in self.customers if c["signup_date"] <= as_of])
        _write_records(folder / "stores.csv",
                       ["store_code", "store_name", "city", "region", "store_type",
                        "opened_date", "updated_at"], self.stores)
        _write_records(folder / "employees.csv",
                       ["employee_code", "full_name", "job_title", "store_code", "hire_date",
                        "updated_at"], self.employees)


def _write_csv(path: Path, columns: list[str], rows: list[list]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(columns)
        writer.writerows(rows)


def _write_records(path: Path, columns: list[str], records: list[dict]) -> None:
    rows = [[_stamp(r[c]) if isinstance(r[c], datetime) else r[c] for c in columns]
            for r in records]
    _write_csv(path, columns, rows)


def _write_json_lines(path: Path, records: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as file:
        file.writelines(json.dumps(record) + "\n" for record in records)
