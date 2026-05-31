# API de Detection d'Anomalies - Spark BiLSTM
# Modele entraine sur des sequences de 1000 event IDs

import numpy as np
from pathlib import Path
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, validator
from typing import List, Optional
from datetime import datetime
import uvicorn
import torch
import json

# Configuration
BASE_DIR = Path(__file__).parent.absolute()
MODEL_PATH = BASE_DIR / "bilstm_model.pth"
CONFIG_PATH = BASE_DIR / "model_config.json"
EXPECTED_LEN = 1000

print("=" * 50)
print("API INCIDENT PREDICTION - SPARK BiLSTM")
print("=" * 50)
print(f"Model path: {MODEL_PATH}")
print(f"Expected sequence length: {EXPECTED_LEN}")

# Définition du modèle BiLSTM
class BiLSTMClassifier(torch.nn.Module):
    def __init__(self, config):
        super(BiLSTMClassifier, self).__init__()
        self.embedding = torch.nn.Embedding(
            config['vocab_size'], config['embedding_dim'], padding_idx=0
        )
        self.lstm = torch.nn.LSTM(
            input_size=config['embedding_dim'],
            hidden_size=config['hidden_dim'],
            num_layers=config['num_layers'],
            batch_first=True,
            dropout=config['dropout'] if config['num_layers'] > 1 else 0,
            bidirectional=config['bidirectional']
        )
        lstm_output_dim = config['hidden_dim'] * (2 if config['bidirectional'] else 1)
        self.dropout = torch.nn.Dropout(config['dropout'])
        self.fc1 = torch.nn.Linear(lstm_output_dim, 128)
        self.fc2 = torch.nn.Linear(128, config['num_classes'])
        self.relu = torch.nn.ReLU()
    
    def forward(self, x):
        embedded = self.embedding(x)
        lstm_out, (hidden, cell) = self.lstm(embedded)
        if self.lstm.bidirectional:
            hidden_last = torch.cat((hidden[-2, :, :], hidden[-1, :, :]), dim=1)
        else:
            hidden_last = hidden[-1, :, :]
        out = self.dropout(hidden_last)
        out = self.relu(self.fc1(out))
        out = self.dropout(out)
        out = self.fc2(out)
        return out

# Chargement du modèle
if MODEL_PATH.exists() and CONFIG_PATH.exists():
    try:
        with open(CONFIG_PATH, 'r') as f:
            model_config = json.load(f)
        
        model = BiLSTMClassifier(model_config)
        checkpoint = torch.load(MODEL_PATH, map_location='cpu')
        
        if 'model_state_dict' in checkpoint:
            model.load_state_dict(checkpoint['model_state_dict'])
        else:
            model.load_state_dict(checkpoint)
        
        model.eval()
        print("✅ Modele BiLSTM charge avec succes!")
        print(f"   Vocab size: {model_config['vocab_size']}")
        print(f"   Hidden dim: {model_config['hidden_dim']}")
    except Exception as e:
        model = None
        print(f"❌ Erreur chargement: {e}")
else:
    model = None
    print(f"❌ Modele non trouve")

# Modèle de données avec validation
class LogSequence(BaseModel):
    sequence: List[int] = Field(
        ..., 
        description=f"Sequence d'Event IDs (exactement {EXPECTED_LEN} valeurs)",
        example=[1, 5, 23, 45, 12] + [0] * (EXPECTED_LEN - 5)
    )
    block_id: Optional[str] = Field(None, description="ID du bloc")
    
    @validator('sequence')
    def check_length(cls, v):
        if len(v) != EXPECTED_LEN:
            raise ValueError(f'La sequence doit avoir exactement {EXPECTED_LEN} valeurs (actuellement: {len(v)})')
        return v

class PredictionResponse(BaseModel):
    block_id: Optional[str]
    prediction: int
    label: str
    probability: float
    confidence: float
    model_used: str
    timestamp: str

# Initialisation FastAPI
app = FastAPI(
    title="Spark Incident Prediction API - BiLSTM",
    description="Detection d'anomalies dans les logs Spark avec modele BiLSTM",
    version="2.0.0"
)

@app.get("/")
async def root():
    return {
        "status": "healthy",
        "model": "BiLSTM_Spark",
        "model_loaded": model is not None,
        "expected_sequence_length": EXPECTED_LEN,
        "timestamp": datetime.now().isoformat()
    }

@app.get("/health")
async def health_check():
    return {
        "status": "alive",
        "model_loaded": model is not None,
        "expected_length": EXPECTED_LEN,
        "model_path": str(MODEL_PATH)
    }

@app.post("/predict", response_model=PredictionResponse)
async def predict(log: LogSequence):
    """Predict if a log sequence is anomalous"""
    
    if model is None:
        raise HTTPException(status_code=500, detail="Model not loaded")
    
    # Conversion en tenseur PyTorch
    sequence_tensor = torch.LongTensor(log.sequence).unsqueeze(0)
    
    # Prédiction
    with torch.no_grad():
        output = model(sequence_tensor)
        probas = torch.softmax(output, dim=1)[0]
        prediction = int(torch.argmax(output, dim=1)[0])
        proba = float(probas[1])
    
    confidence = proba if prediction == 1 else 1 - proba
    label = "Anomalie" if prediction == 1 else "Normal"
    
    return PredictionResponse(
        block_id=log.block_id,
        prediction=prediction,
        label=label,
        probability=proba,
        confidence=confidence,
        model_used="BiLSTM_Spark",
        timestamp=datetime.now().isoformat()
    )

@app.post("/predict_batch")
async def predict_batch(sequences: List[LogSequence]):
    """Predict for multiple sequences"""
    results = []
    for seq in sequences:
        pred = await predict(seq)
        results.append(pred.dict())
    return {"predictions": results, "count": len(results)}

@app.get("/info")
async def model_info():
    return {
        "model_name": "BiLSTM_Spark",
        "expected_sequence_length": EXPECTED_LEN,
        "classes": ["Normal (0)", "Anomalie (1)"],
        "dataset": "Spark",
        "metrics": {
            "f1_score": 0.4706,
            "recall": 0.8000,
            "precision": 0.3333,
            "accuracy": 0.7692
        }
    }

if __name__ == "__main__":
    print("\n" + "=" * 50)
    print("🚀 LANCEMENT API SPARK BiLSTM")
    print("=" * 50)
    print(f"Sequence length requise: {EXPECTED_LEN}")
    print(f"Documentation: http://localhost:8000/docs")
    print(f"Health: http://localhost:8000/health")
    print("=" * 50)
    
    uvicorn.run(
        app, 
        host="0.0.0.0", 
        port=8000, 
        reload=False,
        log_level="info"
    )
