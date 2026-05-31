# test_spark_api.py
# Test de l'API Spark BiLSTM avec sequences de 1000 valeurs

import requests
import json
from pathlib import Path

# Charger les sequences de test
with open(Path(__file__).parent / "test_sequences.json", "r") as f:
    sequences = json.load(f)

API_URL = "http://localhost:8000"

def test_health():
    print("1. TEST HEALTH")
    response = requests.get(f"{API_URL}/health")
    print(f"   Status: {response.status_code}")
    print(f"   Response: {response.json()}")
    return response.status_code == 200

def test_predict_normal():
    print("\n2. TEST PREDICTION - SEQUENCE NORMALE")
    response = requests.post(
        f"{API_URL}/predict",
        json={"sequence": sequences["normal_sequence"], "block_id": "test_normal"}
    )
    result = response.json()
    print(f"   Label: {result['label']}")
    print(f"   Probability: {result['probability']:.4f}")
    print(f"   Confidence: {result['confidence']:.4f}")
    return result['label'] == "Normal"

def test_predict_anomaly():
    print("\n3. TEST PREDICTION - SEQUENCE ANORMALE")
    response = requests.post(
        f"{API_URL}/predict",
        json={"sequence": sequences["anomaly_sequence"], "block_id": "test_anomaly"}
    )
    result = response.json()
    print(f"   Label: {result['label']}")
    print(f"   Probability: {result['probability']:.4f}")
    print(f"   Confidence: {result['confidence']:.4f}")
    return result['label'] == "Anomalie"

if __name__ == "__main__":
    print("=" * 50)
    print("TEST API SPARK BiLSTM")
    print("=" * 50)
    
    if test_health():
        test_predict_normal()
        test_predict_anomaly()
        print("\n✅ Tests termines!")
    else:
        print("\n❌ API non accessible. Lancez: python api.py")
