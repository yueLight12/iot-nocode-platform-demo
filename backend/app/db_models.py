from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text
from app.db import Base
from datetime import datetime

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class Dataset(Base):
    __tablename__ = "datasets"
    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"))
    name = Column(String, index=True)
    filename = Column(String)
    public = Column(Boolean, default=False)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class Model(Base):
    __tablename__ = "models"
    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"))
    name = Column(String, index=True)
    dataset_id = Column(Integer, ForeignKey("datasets.id"), nullable=True)
    model_type = Column(String)
    path = Column(String, nullable=True)
    public = Column(Boolean, default=False)
    metrics = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
