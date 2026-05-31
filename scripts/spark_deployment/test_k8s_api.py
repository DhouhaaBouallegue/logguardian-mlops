# test_k8s_api.py
# Test de l'API deployee sur Kubernetes

import requests
import subprocess

def get_minikube_url():
    """Recupere l'URL du service Minikube"""
    result = subprocess.run(
        ["minikube", "service", "spark-incident-service", "-n", "mlops-spark", "--url"],
        capture_output=True,
        text=True
    )
    if result.returncode == 0:
        return result.stdout.strip()
    return None

def test_api(url):
    print(f"Test de l'API: {url}")
    
    # 1. Health check
    print("\n1. Health Check:")
    try:
        r = requests.get(f"{url}/health", timeout=5)
        print(f"   Status: {r.status_code}")
        print(f"   Response: {r.json()}")
    except Exception as e:
        print(f"   Erreur: {e}")
        return False
    
    # 2. Prediction normale
    print("\n2. Prediction (sequence normale):")
    normal_sequence = list(range(1, 51)) + [0] * 950
    try:
        r = requests.post(f"{url}/predict", json={
            "sequence": normal_sequence,
            "block_id": "test_normal"
        }, timeout=10)
        result = r.json()
        print(f"   Label: {result['label']}")
        print(f"   Probability: {result['probability']:.4f}")
    except Exception as e:
        print(f"   Erreur: {e}")
    
    # 3. Prediction anomalie
    print("\n3. Prediction (sequence anormale):")
    anomaly_sequence = list(range(900, 950)) + [0] * 950
    try:
        r = requests.post(f"{url}/predict", json={
            "sequence": anomaly_sequence,
            "block_id": "test_anomaly"
        }, timeout=10)
        result = r.json()
        print(f"   Label: {result['label']}")
        print(f"   Probability: {result['probability']:.4f}")
    except Exception as e:
        print(f"   Erreur: {e}")
    
    return True

if __name__ == "__main__":
    print("=" * 50)
    print("TEST API KUBERNETES")
    print("=" * 50)
    
    url = get_minikube_url()
    if url:
        test_api(url)
    else:
        print("[ERREUR] Minikube non accessible")
        print("   Lancez d'abord: minikube start")
        print("   Puis: kubectl apply -f spark_deployment/k8s/")
