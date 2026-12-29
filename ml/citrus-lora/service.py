"""API privat untuk model LoRA. Jalankan pada jaringan yang dijangkau backend."""
import os
from contextlib import asynccontextmanager
from secrets import compare_digest
from threading import Lock
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from workflow import CitrusModel

inference_lock = Lock()


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    tanaman: Literal["jeruk"]
    suhu_c: float = Field(ge=-20, le=65)
    kelembapan_pct: float = Field(ge=0, le=100)
    musim: Literal["hujan", "kemarau", "tidak diketahui"]
    fase: Literal["vegetatif", "berbunga", "buah muda", "tidak diketahui"] = "tidak diketahui"
    gejala: str = Field(default="", max_length=240)
    malam_hangat_lembap_berulang: bool = False


@asynccontextmanager
async def lifespan(app):
    app.state.predictor = CitrusModel(
        os.environ.get("TANIPILOT_ADAPTER", "adapter"),
        local_base=os.environ.get("TANIPILOT_LOCAL_BASE"),
    )
    yield


app = FastAPI(title="TaniPilot Citrus LoRA", lifespan=lifespan)


@app.get("/healthz")
def health():
    return {"status": "ready"}


@app.post("/v1/prediksi-penyakit")
def predict(data: Input, authorization: str = Header(default="")):
    token = os.environ.get("TANIPILOT_MODEL_TOKEN")
    if token and not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(status_code=401, detail="Token model diperlukan.")
    with inference_lock:
        return app.state.predictor.predict(data.model_dump())
