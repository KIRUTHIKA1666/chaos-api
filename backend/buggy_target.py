from fastapi import FastAPI
from pydantic import BaseModel
from typing import List, Optional

app = FastAPI(
    title="Buggy Shop API (ChaosAPI Test Target)",
    description="An intentionally fragile API with missing edge-case validation.",
    version="1.0.0"
)

class DiscountRequest(BaseModel):
    price: float
    discount_percent: int
    coupon_code: Optional[str] = None

class OrderStatsRequest(BaseModel):
    user_id: int
    items: List[str]
    age: int

@app.post("/api/calculate-discount")
def calculate_discount(req: DiscountRequest):
    # BUG 1: ZeroDivisionError if discount_percent == 100 (throws 500!)
    multiplier = 100 / (100 - req.discount_percent)

    # BUG 2: IndexError if coupon_code has no "-" (throws 500!)
    if req.coupon_code is not None:
        code_prefix = req.coupon_code.split("-")[1]
    else:
        code_prefix = "NONE"

    return {
        "final_price": round(req.price / multiplier, 2),
        "applied_prefix": code_prefix
    }

@app.post("/api/order-summary")
def order_summary(req: OrderStatsRequest):
    # BUG 3: IndexError if items list is empty [] (throws 500!)
    first_item = req.items[0]

    # BUG 4: Unhandled ValueError if age is negative (throws 500!)
    if req.age < 0:
        raise ValueError("Age cannot be negative!")

    return {
        "user_id": req.user_id,
        "featured_item": first_item.upper(),
        "total_items": len(req.items)
    }
