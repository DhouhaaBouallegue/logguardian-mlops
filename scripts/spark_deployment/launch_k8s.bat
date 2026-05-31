@echo off
echo ===============================================
echo Lancement de l'API sur Kubernetes (Minikube)
echo ===============================================

echo 1. Demarrage de Minikube...
minikube start --cpus=4 --memory=8192

echo 2. Chargement de l'image Docker...
minikube image load spark-incident-api:latest

echo 3. Creation du namespace...
kubectl create namespace mlops-spark

echo 4. Application des configurations...
kubectl apply -f k8s/deployment.yaml
kubectl apply -f k8s/service.yaml
kubectl apply -f k8s/hpa.yaml

echo 5. Attente du deploiement...
kubectl wait --for=condition=available --timeout=60s deployment/spark-incident-api -n mlops-spark

echo 6. Affichage des pods...
kubectl get pods -n mlops-spark

echo 7. Obtention de l'URL...
minikube service spark-incident-service -n mlops-spark --url

echo ===============================================
echo API disponible!
echo Pour voir les logs: kubectl logs -f deployment/spark-incident-api -n mlops-spark
echo Pour arreter: minikube stop
echo ===============================================
