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


class IoTConfig(Base):
    __tablename__ = "iot_configs"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False)
    mode = Column(String, default="local")  # local | cloud
    orion_url = Column(String, nullable=True)
    fiware_service = Column(String, nullable=True)
    fiware_servicepath = Column(String, nullable=True)
    auth_token = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class IoTEvent(Base):
    __tablename__ = "iot_events"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    entity_id = Column(String, index=True, nullable=False)
    source = Column(String, default="manual")
    attrs_json = Column(Text, nullable=False)
    received_at = Column(DateTime, default=datetime.utcnow, index=True)


class AutoTrainConfig(Base):
    __tablename__ = "auto_train_configs"
    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), index=True, nullable=False)
    entity_id = Column(String, index=True, nullable=False)
    enabled = Column(Boolean, default=True)
    task = Column(String, default="classification")
    target = Column(String, nullable=True)
    algorithm = Column(String, nullable=True)
    feature_columns_json = Column(Text, nullable=True)
    preprocess_json = Column(Text, nullable=True)
    params_json = Column(Text, nullable=True)
    test_size = Column(String, default="0.3")
    min_new_events = Column(Integer, default=50)
    sample_limit = Column(Integer, default=1000)
    model_name_prefix = Column(String, nullable=True)
    last_trained_event_id = Column(Integer, nullable=True)
    last_model_id = Column(Integer, nullable=True)
    last_run_at = Column(DateTime, nullable=True)
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
