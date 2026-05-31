// ============================================================================
// CONFIGURATION DES URLS APIS DOCKER
// ============================================================================
const HDFS_API_URL = "http://localhost:8000"; 
const SPARK_API_URL = "http://localhost:8001";

// ✅ CORRIGÉ : API_URL était utilisé mais jamais défini
const API_URL = HDFS_API_URL;

async function simulatePrediction() {
    const input = document.getElementById('logInput').value;
    const resultDiv = document.getElementById('result');

    if (input.trim() === "") {
        resultDiv.innerHTML = "❌ Veuillez entrer des données pour l'analyse.";
        resultDiv.style.color = "#ef4444";
        return;
    }

    resultDiv.innerHTML = "⚡ Analyse par l'IA en cours (Docker/K8s)...";
    resultDiv.style.color = "#a855f7";

    let sequenceValues = input.split(/[\s,]+/).map(Number).filter(n => !isNaN(n));

    if (sequenceValues.length === 0) {
        resultDiv.innerHTML = "❌ Erreur: Format invalide. Entrez une suite de nombres (ex: 1, 4, 12, 3).";
        resultDiv.style.color = "#ef4444";
        return;
    }

    // 🛠️ FIX : Forcer la séquence à faire EXACTEMENT 10 éléments pour satisfaire FastAPI
    while (sequenceValues.length < 10) {
        sequenceValues.push(0); // Remplissage (Padding avec des zéros)
    }
    if (sequenceValues.length > 10) {
        sequenceValues = sequenceValues.slice(0, 10); // Troncature
    }

    const payload = {
        sequence: sequenceValues,
        block_id: "web_test_" + Date.now(),
        dataset_type: "HDFS" // Sera lu par BiLSTM par défaut sur le port 8000
    };

    try {
        const response = await fetch(`${API_URL}/predict`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            const errDetail = await response.json();
            throw new Error(errDetail.detail || `Erreur serveur: ${response.status}`);
        }

        const data = await response.json();
        
        if (data.prediction === 1 || data.label === "Anomalie") {
            resultDiv.innerHTML = `⚠️ ALERTE : Anomalie détectée ! Score de confiance : ${(data.confidence || 0).toFixed(3)}`;
            resultDiv.style.color = "#f87171";
            if (typeof ajouterLigneHistorique === "function") {
                ajouterLigneHistorique(input, data.confidence || 0.95, "Critique");
            }
        } else {
            resultDiv.innerHTML = `✅ STATUS : Normal. Aucune anomalie détectée.`;
            resultDiv.style.color = "#34d399";
            if (typeof ajouterLigneHistorique === "function") {
                ajouterLigneHistorique(input, data.confidence || 0.05, "Normal");
            }
        }

    } catch (error) {
        console.error("Erreur lors de la prédiction :", error);
        resultDiv.innerHTML = `❌ Erreur : ${error.message}`;
        resultDiv.style.color = "#ef4444";
    }
}
/**
 * Gère le chargement et la lecture du fichier de logs importé
 */
function handleLogFileUpload(event) {
    const file = event.target.files[0];
    const fileNameDisplay = document.getElementById('fileNameDisplay');
    const resultDiv = document.getElementById('result');

    if (!file) {
        if (fileNameDisplay) fileNameDisplay.innerText = "Aucun fichier choisi";
        return;
    }

    // Affichage du nom du fichier sélectionné
    if (fileNameDisplay) {
        fileNameDisplay.innerText = `📄 ${file.name} (${(file.size / 1024).toFixed(2)} KB)`;
    }

    const reader = new FileReader();
    
    // Phase de lecture du contenu du fichier
    reader.onload = function(e) {
        const textContent = e.target.result.trim();
        
        if (textContent === "") {
            resultDiv.innerHTML = "❌ Le fichier importé est vide.";
            resultDiv.style.color = "#ef4444";
            return;
        }

        // Extraction de la première ligne significative pour le test unitaire du terminal
        const lines = textContent.split('\n');
        const firstLine = lines[0].trim();

        // Remplissage automatique du champ texte pour donner du feedback visuel à l'utilisateur
        const logInput = document.getElementById('logInput');
        if (logInput) {
            logInput.value = firstLine;
        }

        resultDiv.innerHTML = `⚙️ Fichier chargé avec succès (${lines.length} ligne(s) détectée(s)). Analyse de la première ligne en cours...`;
        resultDiv.style.color = "#a855f7";

        // Déclenchement automatique de l'analyse via l'infrastructure MLOps
        setTimeout(() => {
            simulatePrediction();
        }, 600);
    };

    reader.onerror = function() {
        resultDiv.innerHTML = "❌ Erreur lors de la lecture physique du fichier.";
        resultDiv.style.color = "#ef4444";
    };

    // Lecture sous forme de texte brut
    reader.readAsText(file);
}
async function checkApi() {
    // 1. VÉRIFICATION DE L'API HDFS (Port 8000)
    try {
        const responseHdfs = await fetch(`${HDFS_API_URL}/api/status`);
        const dataHdfs = await responseHdfs.json();
        console.log("Connexion Docker HDFS réussie ! ", dataHdfs);
        if (document.getElementById('hdfs-status')) {
            document.getElementById('hdfs-status').innerText = "Connecté (Port 8000)";
        }
    } catch (error) {
        console.log("L'API Docker HDFS (8000) n'est pas encore lancée.");
    }

    // 2. VÉRIFICATION DE L'API SPARK (Port 8001)
    try {
        const responseSpark = await fetch(`${SPARK_API_URL}/api/status`);
        const dataSpark = await responseSpark.json();
        console.log("Connexion Docker Spark réussie ! ", dataSpark);
        if (document.getElementById('spark-count') && dataSpark.spark_apps) {
            document.getElementById('spark-count').innerText = dataSpark.spark_apps;
        }
    } catch (error) {
        console.log("L'API Docker Spark (8001) n'est pas encore lancée.");
    }
}

checkApi();
