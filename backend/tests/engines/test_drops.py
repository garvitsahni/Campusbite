from datetime import datetime, timedelta

import pytest

from app.config import Settings
from app.engines.drops import (
    DROP_CLOSED,
    BillParticipant,
    compute_bill,
    fee_split,
    join_block_reason,
    progress,
    tier_discount_paise,
)

NOW = datetime(2026, 12, 16, 6, 30)


@pytest.mark.parametrize(
    "participants,expected",
    [
        (0, 0),
        (1, 0),
        (2, 0),
        (3, 1000),
        (4, 1000),
        (5, 1000),
        (6, 2000),
        (9, 2000),
        (10, 3500),
        (12, 3500),
        (25, 3500),
    ],
)
def test_tier_boundaries(participants, expected):
    assert tier_discount_paise(participants) == expected


@pytest.mark.parametrize(
    "participants,current,next_tier,needed",
    [
        (0, 0, 1000, 3),
        (2, 0, 1000, 1),
        (3, 1000, 2000, 3),
        (5, 1000, 2000, 1),
        (6, 2000, 3500, 4),
        (9, 2000, 3500, 1),
        (10, 3500, None, 0),
        (15, 3500, None, 0),
    ],
)
def test_progress_helper(participants, current, next_tier, needed):
    result = progress(participants)
    assert result.current_tier_paise == current
    assert result.next_tier_paise == next_tier
    assert result.participants_needed == needed


def test_join_allowed_before_cutoff():
    assert join_block_reason("open", NOW + timedelta(hours=1), NOW) is None


def test_join_allowed_exactly_at_cutoff():
    assert join_block_reason("open", NOW, NOW) is None


def test_join_rejected_after_cutoff():
    assert join_block_reason("open", NOW - timedelta(seconds=1), NOW) == DROP_CLOSED


@pytest.mark.parametrize("status", ["locked", "ready", "collected", "cancelled"])
def test_join_rejected_when_not_open(status):
    assert join_block_reason(status, NOW + timedelta(hours=5), NOW) == DROP_CLOSED


def test_fee_split_even():
    assert fee_split(3000, [1, 2, 3, 4]) == {1: 750, 2: 750, 3: 750, 4: 750}


def test_fee_split_remainder_goes_to_earliest_joiners():
    fees = fee_split(3000, [10, 20, 30, 40, 50, 60, 70])
    assert fees == {10: 429, 20: 429, 30: 429, 40: 429, 50: 428, 60: 428, 70: 428}
    assert sum(fees.values()) == 3000


def test_fee_split_single_and_empty_and_zero():
    assert fee_split(3000, [5]) == {5: 3000}
    assert fee_split(3000, []) == {}
    assert fee_split(0, [1, 2]) == {1: 0, 2: 0}


def test_bill_three_participants_unlocks_tier_one():
    lines = compute_bill(
        [BillParticipant(1, 5000), BillParticipant(2, 8000), BillParticipant(3, 3000)]
    )
    assert [
        (l.subtotal_paise, l.discount_paise, l.delivery_fee_share_paise, l.payable_paise)
        for l in lines
    ] == [
        (5000, 1000, 1000, 5000),
        (8000, 1000, 1000, 8000),
        (3000, 1000, 1000, 3000),
    ]


def test_bill_two_participants_has_no_discount():
    lines = compute_bill([BillParticipant(1, 5000), BillParticipant(2, 7000)])
    assert [(l.discount_paise, l.delivery_fee_share_paise, l.payable_paise) for l in lines] == [
        (0, 1500, 6500),
        (0, 1500, 8500),
    ]


def test_discount_never_exceeds_subtotal():
    lines = compute_bill(
        [BillParticipant(i, 500) for i in (1, 2, 3)]
    )
    for line in lines:
        assert line.discount_paise == 500
        assert line.subtotal_paise - line.discount_paise == 0
        assert line.payable_paise == 1000  # zero remaining subtotal + fee share


def test_bill_respects_config():
    settings = Settings(drop_tiers=((2, 500),), drop_delivery_fee_paise=1000)
    lines = compute_bill(
        [BillParticipant(1, 5000), BillParticipant(2, 5000)], settings
    )
    assert [(l.discount_paise, l.delivery_fee_share_paise, l.payable_paise) for l in lines] == [
        (500, 500, 5000),
        (500, 500, 5000),
    ]
