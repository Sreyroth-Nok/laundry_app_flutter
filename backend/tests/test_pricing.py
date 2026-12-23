"""PRD 5.2 pricing, including the PRD's own examples and test cases 11-13."""

from decimal import Decimal as D

from app.services.pricing import calculate, round_weight


def test_prd_example_estimate_and_final() -> None:
    # Normal Washing $1.00/kg, minimum 3 kg, delivery fee $1.00
    estimate = calculate(D("5"), D("1.00"), D("3"), D("1.00"))
    final = calculate(D("6"), D("1.00"), D("3"), D("1.00"))
    assert estimate.total == D("6.00")
    assert final.total == D("7.00")


def test_minimum_weight_applies() -> None:
    """PRD test case 13: 2 kg with a 3 kg minimum is billed as 3 kg."""
    b = calculate(D("2"), D("1.00"), D("3"), D("1.00"))
    assert b.billable_weight_kg == D("3")
    assert b.subtotal == D("3.00")
    assert b.total == D("4.00")


def test_no_minimum_and_no_fee() -> None:
    b = calculate(D("4.5"), D("1.50"), D("0"), D("0"))
    assert b.total == D("6.75")


def test_subtotal_rounds_half_up_to_the_cent() -> None:
    # 2.5 x 1.33 = 3.325 -> 3.33 (half up), never 3.32 as float maths might give
    assert calculate(D("2.5"), D("1.33"), D("0"), D("0")).subtotal == D("3.33")


def test_weight_rounds_to_tenth_kg() -> None:
    assert round_weight(D("6.25")) == D("6.3")
    assert round_weight(D("6.24")) == D("6.2")
