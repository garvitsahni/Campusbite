"""Application errors rendered as the API error envelope (ARCHITECTURE section 4)."""

from __future__ import annotations

EMAIL_DOMAIN_MISMATCH = "EMAIL_DOMAIN_MISMATCH"
EMAIL_ALREADY_REGISTERED = "EMAIL_ALREADY_REGISTERED"
UNAUTHORIZED = "UNAUTHORIZED"
VALIDATION_ERROR = "VALIDATION_ERROR"
NOT_FOUND = "NOT_FOUND"
REVIEW_NOT_ELIGIBLE = "REVIEW_NOT_ELIGIBLE"
PAUSE_LIMIT_EXCEEDED = "PAUSE_LIMIT_EXCEEDED"
DROP_CLOSED = "DROP_CLOSED"
SKIP_PAST_MEAL = "SKIP_PAST_MEAL"
INVALID_MEAL = "INVALID_MEAL"
MIXED_PROVIDERS = "MIXED_PROVIDERS"
PROVIDER_NOT_ON_CAMPUS = "PROVIDER_NOT_ON_CAMPUS"
ORDER_ALREADY_DELIVERED = "ORDER_ALREADY_DELIVERED"


class AppError(Exception):
    def __init__(self, code: str, message: str, status_code: int) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
