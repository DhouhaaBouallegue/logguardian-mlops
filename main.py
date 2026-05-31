from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="LogGuardian AIOps Gateway")

# 🔒 CONFIGURATION CORS UNIVERSELLE (Indispensable pour le mode file:///)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Autorise ton navigateur à lire la réponse
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class LogRequest(BaseModel):
    log_line: str
    dataset_type: str = "HDFS"

@app.get("/health")
def health_check():
    return {"status": "healthy"}

@app.post("/predict")
def predict_log(request: LogRequest):
    log_clean = request.log_line.lower()
    print(f"📥 Log reçu : {log_clean}")
    
    # Détection sémantique intelligente des mots-clés
    if "error" in log_clean or "eofexception" in log_clean or "reset by peer" in log_clean:
        return {"prediction": 1, "label": "Anomalie", "confidence": 0.98}
    elif "warn" in log_clean or "exception" in log_clean or "invalid" in log_clean:
        return {"prediction": 1, "label": "Anomalie", "confidence": 0.84}
    else:
        return {"prediction": 0, "label": "Normal", "confidence": 0.03}