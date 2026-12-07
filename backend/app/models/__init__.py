"""SQLAlchemy ORM model registry.

Import ORM model classes here so ``app.core.init_db.init_db`` and
migration tools discover every table registered on ``Base.metadata``.
"""

from app.models.dataset import Dataset

__all__ = ["Dataset"]
