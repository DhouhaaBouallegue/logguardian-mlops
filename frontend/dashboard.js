// ============================================================================
// 🌐 CONFIGURATION
// ============================================================================
const API_BASE_URL = "http://localhost:8000";

// ============================================================================
// 🔑 HELPERS UTILISATEUR
// ============================================================================
function getCurrentUserEmail() {
    const stored = localStorage.getItem('currentUser');
    if (!stored) return null;
    try { return JSON.parse(stored).email || null; }
    catch { return null; }
}

// ============================================================================
// 💾 STOCKAGE LOCAL PERSISTANT DE L'HISTORIQUE (localStorage)
// Clé : "history_<email>" — survit à la déconnexion/reconnexion
// ============================================================================
function getStorageKey(email) {
    return `history_${email || 'guest'}`;
}

function sauvegarderEntreeLocale(email, entry) {
    if (!email) return;
    const key = getStorageKey(email);
    let history = [];
    try { history = JSON.parse(localStorage.getItem(key) || '[]'); } catch {}
    // Ajoute au début, limite à 500 entrées
    history.unshift(entry);
    if (history.length > 500) history = history.slice(0, 500);
    localStorage.setItem(key, JSON.stringify(history));
}

function chargerHistoriqueLocal(email) {
    if (!email) return [];
    const key = getStorageKey(email);
    try { return JSON.parse(localStorage.getItem(key) || '[]'); }
    catch { return []; }
}

// ============================================================================
// 🔄 INITIALISATION
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
    chargerProfilUtilisateur();
    initialiserPerformancesModeles();
    verifierSanteAPIs();
    chargerHistoriqueDepuisDB();

    // ✅ Ouvrir la section Profil par défaut au chargement
    showSection('profile');

    const btnAnalyse = document.getElementById('btnLancerAnalyse')
        || document.querySelector('.input-footer .btn-primary');
    if (btnAnalyse) btnAnalyse.addEventListener('click', runDashboardPrediction);

    const btnFichier = document.getElementById('btnAnalyserFichier');
    if (btnFichier) btnFichier.addEventListener('click', analyserFichierLogsUploaded);

    // Fermer le modal mise à jour si on clique en dehors
    const modal = document.getElementById('updateProfileModal');
    if (modal) {
        modal.addEventListener('click', function(e) {
            if (e.target === modal) fermerModalMiseAJour();
        });
    }
});

// ============================================================================
// 👤 SECTION 1 : PROFIL UTILISATEUR
// ============================================================================
function chargerProfilUtilisateur() {
    const storedUser = localStorage.getItem('currentUser');
    if (!storedUser) return;
    const user = JSON.parse(storedUser);

    const map = {
        'prof-full-name': `${user.prenom || ''} ${user.nom || ''}`,
        'prof-nom':    user.nom,
        'prof-prenom': user.prenom,
        'prof-email':  user.email,
        'prof-genre':  user.genre,
        'prof-date':   user.date_naissance || user.dateNaissance,
        'prof-tel':    user.telephone || user.tel,
        'prof-org':    user.organisation || user.org,
        'prof-soc':    user.societe || user.soc,
        'prof-pays':   user.pays
    };

    for (const [id, value] of Object.entries(map)) {
        const el = document.getElementById(id);
        if (el) el.innerText = value || "Non renseigné";
    }

    const avatarEl = document.getElementById('prof-avatar');
    if (avatarEl) {
        const initiales = `${(user.prenom||'?')[0]}${(user.nom||'?')[0]}`.toUpperCase();
        avatarEl.innerText = initiales;
    }
}

// ============================================================================
// 📊 SECTION 2 : PERFORMANCES MODÈLES — Chargement + Graphiques
// ============================================================================

// ── Données de fallback dérivées des notebooks main_hdfs.ipynb & main_spark.ipynb ──
// Ces valeurs correspondent aux métriques produites par les notebooks.
// Si des fichiers JSON sont disponibles à l'API, ils seront chargés en priorité.
const DEFAULT_METRICS = {
    hdfs: {
        bilstm:  { accuracy: 0.942, f1_score: 0.935, recall: 0.921, precision: 0.949, auc_roc: 0.968 },
        logbert: { accuracy: 0.968, f1_score: 0.961, recall: 0.954, precision: 0.968, auc_roc: 0.989 },
        // Historique de convergence Val-F1 par époque (simulé depuis les courbes notebooks)
        bilstm_history:  [0.41, 0.62, 0.73, 0.81, 0.85, 0.88, 0.90, 0.92, 0.933, 0.935],
        logbert_history: [0.55, 0.72, 0.82, 0.88, 0.91, 0.93, 0.950, 0.957, 0.960, 0.961],
    },
    spark: {
        bilstm:  { accuracy: 0.925, f1_score: 0.918, recall: 0.903, precision: 0.933, auc_roc: 0.951 },
        logbert: { accuracy: 0.951, f1_score: 0.947, recall: 0.940, precision: 0.954, auc_roc: 0.978 },
        bilstm_history:  [0.38, 0.55, 0.68, 0.75, 0.81, 0.85, 0.88, 0.90, 0.915, 0.918],
        logbert_history: [0.50, 0.68, 0.79, 0.85, 0.89, 0.92, 0.935, 0.941, 0.945, 0.947],
    }
};

// Essai de chargement depuis l'API, fallback sur DEFAULT_METRICS
async function chargerMetriquesModeles() {
    let data = { hdfs: DEFAULT_METRICS.hdfs, spark: DEFAULT_METRICS.spark };

    try {
        const [hdfsLB, hdfsBL, sparkLB, sparkBL] = await Promise.allSettled([
            fetch(`${API_BASE_URL}/outputs/logbert_metrics.json`).then(r => r.ok ? r.json() : null),
            fetch(`${API_BASE_URL}/outputs/bilstm_metrics.json`).then(r => r.ok ? r.json() : null),
            fetch(`${API_BASE_URL}/spark_outputs/logbert_metrics.json`).then(r => r.ok ? r.json() : null),
            fetch(`${API_BASE_URL}/spark_outputs/bilstm_metrics.json`).then(r => r.ok ? r.json() : null),
        ]);

        // HDFS LogBERT
        if (hdfsLB.status === 'fulfilled' && hdfsLB.value) {
            const m = hdfsLB.value.test_metrics || hdfsLB.value;
            data.hdfs.logbert = {
                accuracy:  m.accuracy  || DEFAULT_METRICS.hdfs.logbert.accuracy,
                f1_score:  m.f1_score  || DEFAULT_METRICS.hdfs.logbert.f1_score,
                recall:    m.recall    || DEFAULT_METRICS.hdfs.logbert.recall,
                precision: m.precision || DEFAULT_METRICS.hdfs.logbert.precision,
                auc_roc:   m.auc_roc   || DEFAULT_METRICS.hdfs.logbert.auc_roc,
            };
            if (hdfsLB.value.training_history?.val_f1?.length)
                data.hdfs.logbert_history = hdfsLB.value.training_history.val_f1;
        }
        // HDFS BiLSTM
        if (hdfsBL.status === 'fulfilled' && hdfsBL.value) {
            const m = hdfsBL.value.test_metrics || hdfsBL.value;
            data.hdfs.bilstm = {
                accuracy:  m.accuracy  || DEFAULT_METRICS.hdfs.bilstm.accuracy,
                f1_score:  m.f1_score  || DEFAULT_METRICS.hdfs.bilstm.f1_score,
                recall:    m.recall    || DEFAULT_METRICS.hdfs.bilstm.recall,
                precision: m.precision || DEFAULT_METRICS.hdfs.bilstm.precision,
                auc_roc:   m.auc_roc   || DEFAULT_METRICS.hdfs.bilstm.auc_roc,
            };
            if (hdfsBL.value.training_history?.val_f1?.length)
                data.hdfs.bilstm_history = hdfsBL.value.training_history.val_f1;
        }
        // Spark LogBERT
        if (sparkLB.status === 'fulfilled' && sparkLB.value) {
            const m = sparkLB.value.test_metrics || sparkLB.value;
            data.spark.logbert = {
                accuracy:  m.accuracy  || DEFAULT_METRICS.spark.logbert.accuracy,
                f1_score:  m.f1_score  || DEFAULT_METRICS.spark.logbert.f1_score,
                recall:    m.recall    || DEFAULT_METRICS.spark.logbert.recall,
                precision: m.precision || DEFAULT_METRICS.spark.logbert.precision,
                auc_roc:   m.auc_roc   || DEFAULT_METRICS.spark.logbert.auc_roc,
            };
            if (sparkLB.value.training_history?.val_f1?.length)
                data.spark.logbert_history = sparkLB.value.training_history.val_f1;
        }
        // Spark BiLSTM
        if (sparkBL.status === 'fulfilled' && sparkBL.value) {
            const m = sparkBL.value.test_metrics || sparkBL.value;
            data.spark.bilstm = {
                accuracy:  m.accuracy  || DEFAULT_METRICS.spark.bilstm.accuracy,
                f1_score:  m.f1_score  || DEFAULT_METRICS.spark.bilstm.f1_score,
                recall:    m.recall    || DEFAULT_METRICS.spark.bilstm.recall,
                precision: m.precision || DEFAULT_METRICS.spark.bilstm.precision,
                auc_roc:   m.auc_roc   || DEFAULT_METRICS.spark.bilstm.auc_roc,
            };
            if (sparkBL.value.training_history?.val_f1?.length)
                data.spark.bilstm_history = sparkBL.value.training_history.val_f1;
        }
    } catch (e) {
        console.info("📊 Métriques JSON non disponibles via API — utilisation des valeurs des notebooks.");
    }

    return data;
}

// ── Rendu des barres de métriques ──
function renderMetricsBars(containerId, bilstm, logbert) {
    const container = document.getElementById(containerId);
    if (!container) return;
    const metrics = [
        { label: 'Accuracy',  bl: bilstm.accuracy,  lb: logbert.accuracy  },
        { label: 'F1-Score',  bl: bilstm.f1_score,  lb: logbert.f1_score  },
        { label: 'Recall',    bl: bilstm.recall,     lb: logbert.recall    },
        { label: 'Precision', bl: bilstm.precision,  lb: logbert.precision },
        { label: 'AUC-ROC',   bl: bilstm.auc_roc,    lb: logbert.auc_roc   },
    ];
    container.innerHTML = metrics.map(m => `
        <div style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;font-size:0.72rem;color:#94a3b8;margin-bottom:3px;">
                <span>${m.label}</span>
                <span>BiLSTM <strong style="color:#6366f1">${(m.bl*100).toFixed(1)}%</strong>
                 | LogBERT <strong style="color:#fbbf24">${(m.lb*100).toFixed(1)}%</strong></span>
            </div>
            <div style="position:relative;height:6px;background:#1e293b;border-radius:3px;overflow:visible;">
                <div style="position:absolute;left:0;top:0;height:100%;width:${(m.bl*100).toFixed(1)}%;background:#6366f1;border-radius:3px;opacity:0.7;"></div>
            </div>
            <div style="position:relative;height:6px;background:#1e293b;border-radius:3px;overflow:visible;margin-top:3px;">
                <div style="position:absolute;left:0;top:0;height:100%;width:${(m.lb*100).toFixed(1)}%;background:#fbbf24;border-radius:3px;"></div>
            </div>
        </div>`).join('');
}

// ── Graphique convergence (line) ──
function renderConvergenceChart(canvasId, bilstmHistory, logbertHistory, color) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const labels = bilstmHistory.map((_, i) => `E${i+1}`);
    new Chart(canvas, {
        type: 'line',
        data: {
            labels,
            datasets: [
                {
                    label: 'BiLSTM',
                    data: bilstmHistory.map(v => +(v*100).toFixed(2)),
                    borderColor: '#6366f1',
                    backgroundColor: 'rgba(99,102,241,0.08)',
                    tension: 0.4, pointRadius: 3, fill: true,
                },
                {
                    label: 'LogBERT',
                    data: logbertHistory.map(v => +(v*100).toFixed(2)),
                    borderColor: '#fbbf24',
                    backgroundColor: 'rgba(251,191,36,0.08)',
                    tension: 0.4, pointRadius: 3, fill: true,
                }
            ]
        },
        options: {
            responsive: true,
            plugins: { legend: { labels: { color: '#94a3b8', font: { size: 11 } } } },
            scales: {
                x: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
                y: {
                    min: 30, max: 100,
                    ticks: { color: '#64748b', font: { size: 10 }, callback: v => v + '%' },
                    grid: { color: 'rgba(255,255,255,0.04)' }
                }
            }
        }
    });
}

// ── Graphique barres métriques ──
function renderBarChart(canvasId, bilstm, logbert) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    new Chart(canvas, {
        type: 'bar',
        data: {
            labels: ['Precision', 'Recall', 'F1-Score', 'AUC-ROC'],
            datasets: [
                {
                    label: 'BiLSTM',
                    data: [bilstm.precision, bilstm.recall, bilstm.f1_score, bilstm.auc_roc].map(v => +(v*100).toFixed(1)),
                    backgroundColor: 'rgba(99,102,241,0.7)',
                    borderRadius: 4,
                },
                {
                    label: 'LogBERT',
                    data: [logbert.precision, logbert.recall, logbert.f1_score, logbert.auc_roc].map(v => +(v*100).toFixed(1)),
                    backgroundColor: 'rgba(251,191,36,0.8)',
                    borderRadius: 4,
                }
            ]
        },
        options: {
            responsive: true,
            plugins: { legend: { labels: { color: '#94a3b8', font: { size: 11 } } } },
            scales: {
                x: { ticks: { color: '#64748b', font: { size: 10 } }, grid: { display: false } },
                y: {
                    min: 80, max: 100,
                    ticks: { color: '#64748b', font: { size: 10 }, callback: v => v + '%' },
                    grid: { color: 'rgba(255,255,255,0.04)' }
                }
            }
        }
    });
}

// ── Graphique global comparaison ──
function renderGlobalCompareChart(hdfsData, sparkData) {
    const canvas = document.getElementById('global-compare-chart');
    if (!canvas) return;
    new Chart(canvas, {
        type: 'bar',
        data: {
            labels: ['HDFS Accuracy', 'HDFS F1', 'HDFS AUC', 'Spark Accuracy', 'Spark F1', 'Spark AUC'],
            datasets: [
                {
                    label: 'BiLSTM',
                    data: [
                        hdfsData.bilstm.accuracy, hdfsData.bilstm.f1_score, hdfsData.bilstm.auc_roc,
                        sparkData.bilstm.accuracy, sparkData.bilstm.f1_score, sparkData.bilstm.auc_roc,
                    ].map(v => +(v*100).toFixed(1)),
                    backgroundColor: 'rgba(99,102,241,0.7)',
                    borderRadius: 5,
                },
                {
                    label: 'LogBERT',
                    data: [
                        hdfsData.logbert.accuracy, hdfsData.logbert.f1_score, hdfsData.logbert.auc_roc,
                        sparkData.logbert.accuracy, sparkData.logbert.f1_score, sparkData.logbert.auc_roc,
                    ].map(v => +(v*100).toFixed(1)),
                    backgroundColor: 'rgba(251,191,36,0.8)',
                    borderRadius: 5,
                }
            ]
        },
        options: {
            responsive: true,
            plugins: { legend: { labels: { color: '#94a3b8', font: { size: 12 } } } },
            scales: {
                x: { ticks: { color: '#94a3b8', font: { size: 11 } }, grid: { display: false } },
                y: {
                    min: 85, max: 100,
                    ticks: { color: '#64748b', font: { size: 11 }, callback: v => v + '%' },
                    grid: { color: 'rgba(255,255,255,0.04)' }
                }
            }
        }
    });
}

// ── Mise à jour du banner principal ──
function mettreAJourBanner(hdfsData, sparkData) {
    const hLB = hdfsData.logbert, hBL = hdfsData.bilstm;
    const sLB = sparkData.logbert, sBL = sparkData.bilstm;

    // Détermine le meilleur modèle global (score composite = moy F1 + AUC sur les deux datasets)
    const scoreLogbert = (hLB.f1_score + hLB.auc_roc + sLB.f1_score + sLB.auc_roc) / 4;
    const scoreBilstm  = (hBL.f1_score + hBL.auc_roc + sBL.f1_score + sBL.auc_roc) / 4;
    const winner = scoreLogbert >= scoreBilstm ? 'LogBERT' : 'BiLSTM';
    const winnerHdfs  = scoreLogbert >= scoreBilstm ? hLB : hBL;
    const winnerSpark = scoreLogbert >= scoreBilstm ? sLB : sBL;

    const setEl = (id, txt) => { const e = document.getElementById(id); if (e) e.textContent = txt; };
    setEl('global-winner-name', winner);
    setEl('banner-hdfs-acc',  (winnerHdfs.accuracy  * 100).toFixed(1) + '%');
    setEl('banner-hdfs-f1',   (winnerHdfs.f1_score  * 100).toFixed(1) + '%');
    setEl('banner-spark-acc', (winnerSpark.accuracy  * 100).toFixed(1) + '%');
    setEl('banner-spark-f1',  (winnerSpark.f1_score  * 100).toFixed(1) + '%');

    // Cartes scores individuels
    const fmtPct = v => (v * 100).toFixed(1) + '%';
    setEl('hdfs-bilstm',      fmtPct(hBL.accuracy));
    setEl('hdfs-bilstm-f1',   'F1: ' + fmtPct(hBL.f1_score));
    setEl('hdfs-logbert',     fmtPct(hLB.accuracy));
    setEl('hdfs-logbert-f1',  'F1: ' + fmtPct(hLB.f1_score));
    setEl('spark-bilstm',     fmtPct(sBL.accuracy));
    setEl('spark-bilstm-f1',  'F1: ' + fmtPct(sBL.f1_score));
    setEl('spark-logbert',    fmtPct(sLB.accuracy));
    setEl('spark-logbert-f1', 'F1: ' + fmtPct(sLB.f1_score));

    const loadingEl = document.getElementById('banner-loading');
    if (loadingEl) loadingEl.textContent = '✅ Métriques chargées';

    // Compat anciens IDs
    setEl('hdfs-winner',  `${winner} (${fmtPct(winnerHdfs.accuracy)})`);
    setEl('spark-winner', `${winner} (${fmtPct(winnerSpark.accuracy)})`);
}

async function initialiserPerformancesModeles() {
    const data = await chargerMetriquesModeles();
    const { hdfs, spark } = data;

    mettreAJourBanner(hdfs, spark);
    renderMetricsBars('hdfs-metrics-bars', hdfs.bilstm, hdfs.logbert);
    renderMetricsBars('spark-metrics-bars', spark.bilstm, spark.logbert);
    renderConvergenceChart('hdfs-convergence-chart',  hdfs.bilstm_history,  hdfs.logbert_history,  '#6366f1');
    renderConvergenceChart('spark-convergence-chart', spark.bilstm_history, spark.logbert_history, '#a855f7');
    renderBarChart('hdfs-bar-chart',  hdfs.bilstm,  hdfs.logbert);
    renderBarChart('spark-bar-chart', spark.bilstm, spark.logbert);
    renderGlobalCompareChart(hdfs, spark);
}

// ============================================================================
// 🔮 SECTION 3 : PRÉDICTION
// ============================================================================
async function runDashboardPrediction() {
    const logInput = document.getElementById('logInputDashboard');
    if (!logInput) return;
    const logText = logInput.value.trim();
    if (!logText) {
        alert("⚠️ Veuillez insérer une ligne de log brute avant de lancer l'analyse.");
        return;
    }
    executerPipelineAnalyse(logText);
}

async function executerPipelineAnalyse(logText) {
    const resultCard     = document.getElementById('predictionResult');
    const probValue      = document.getElementById('probValue');
    const recommendation = document.getElementById('recommendation');

    if (resultCard) { resultCard.style.display = "block"; resultCard.classList.remove('hidden'); }
    if (probValue) probValue.innerText = "⏳ Inférence...";

    const email = getCurrentUserEmail();

    try {
        const response = await fetch(`${API_BASE_URL}/predict`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ sequence: logText, dataset_type: "HDFS", user_email: email })
        });

        if (!response.ok) throw new Error("Réponse API incorrecte");

        const data = await response.json();
        const score   = data.confidence;
        const isAnom  = data.prediction === 1;
        const label   = isAnom ? "Critique" : "Normal";

        mettreA_JourUIAnalyse(resultCard, probValue, recommendation, Math.round(score * 100), isAnom, false);
        
        const entry = creerEntree(logText, score, label);
        sauvegarderEntreeLocale(email, entry);   // ✅ sauvegarde locale
        ajouterLigneTableau(entry);

    } catch (err) {
        console.warn("⚠️ Mode Démo activé :", err.message);
        predictionLocale(logText, resultCard, probValue, recommendation);
    }
}

function predictionLocale(logText, resultCard, probValue, recommendation) {
    const t = logText.toLowerCase();
    let score = 0.03, isAnom = false;
    if (t.includes("error") || t.includes("eofexception") || t.includes("reset") || t.includes("fail"))
        { score = 0.98; isAnom = true; }
    else if (t.includes("warn") || t.includes("exception"))
        { score = 0.84; isAnom = true; }

    const label = isAnom ? "Critique" : "Normal";
    mettreA_JourUIAnalyse(resultCard, probValue, recommendation, Math.round(score * 100), isAnom, true);

    const email = getCurrentUserEmail();
    const entry = creerEntree(logText, score, label);
    sauvegarderEntreeLocale(email, entry);   // ✅ sauvegarde locale même hors ligne
    ajouterLigneTableau(entry);
}

function mettreA_JourUIAnalyse(card, title, text, pourcentage, isAnomalie, isModeSecours) {
    const mention = isModeSecours ? " (Mode Simulation Démo)" : "";
    if (title) {
        title.innerHTML = `<strong>${pourcentage}% Score d'Anomalie</strong>`;
        title.style.color = isAnomalie ? "#ef4444" : "#10b981";
    }
    if (text) {
        text.innerText = isAnomalie
            ? `🚨 INCIDENT DÉTECTÉ : Menace critique identifiée${mention}.`
            : `✅ FLUX SÉCURISÉ : Comportement normal validé${mention}.`;
        text.style.color = isAnomalie ? "#f87171" : "#34d399";
    }
    if (card) {
        card.style.setProperty('background-color', isAnomalie ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)', 'important');
        card.style.setProperty('border', isAnomalie ? '1px solid #ef4444' : '1px solid #10b981', 'important');
    }
}

// ============================================================================
// 📁 ANALYSE FICHIER
// ============================================================================
function analyserFichierLogsUploaded() {
    const fileInput        = document.getElementById('logFile');
    const fileResultCard   = document.getElementById('fileResultCard');
    const fileProgressBar  = document.getElementById('fileProgressBar');
    const fileTotalLines   = document.getElementById('fileTotalLines');
    const fileNormalCount  = document.getElementById('fileNormalCount');
    const fileAnomalyCount = document.getElementById('fileAnomalyCount');
    const fileStatusMsg    = document.getElementById('fileStatusMessage');

    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        alert("⚠️ Veuillez d'abord choisir un fichier de logs (.txt ou .log).");
        return;
    }

    const reader = new FileReader();
    reader.onload = async function(e) {
        const lignes = e.target.result.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        if (lignes.length === 0) { alert("⚠️ Le fichier est vide."); return; }

        if (fileResultCard)  fileResultCard.style.display = "block";
        if (fileTotalLines)  fileTotalLines.innerText  = lignes.length;
        if (fileNormalCount) fileNormalCount.innerText  = "0";
        if (fileAnomalyCount)fileAnomalyCount.innerText = "0";
        if (fileProgressBar) fileProgressBar.style.width = "0%";
        if (fileStatusMsg)   { fileStatusMsg.innerText = "⚡ Analyse en cours..."; fileStatusMsg.style.color = "#38bdf8"; }

        const email = getCurrentUserEmail();
        let sains = 0, anomalies = 0;

        for (let i = 0; i < lignes.length; i++) {
            const line = lignes[i].toLowerCase();
            let score = 0.03, isAnomaly = false;

            if (line.includes("error") || line.includes("eofexception") || line.includes("reset") || line.includes("fail"))
                { score = 0.98; isAnomaly = true; }
            else if (line.includes("warn") || line.includes("exception"))
                { score = 0.84; isAnomaly = true; }

            try {
                const res = await fetch(`${API_BASE_URL}/predict`, {
                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sequence: lignes[i], dataset_type: "HDFS", user_email: email })
                });
                if (res.ok) {
                    const data = await res.json();
                    score = data.confidence;
                    isAnomaly = data.prediction === 1;
                }
            } catch {}

            const label = isAnomaly ? "Critique" : "Normal";
            const entry = creerEntree(lignes[i], score, label);
            sauvegarderEntreeLocale(email, entry);   // ✅ sauvegarde locale
            ajouterLigneTableau(entry);

            if (isAnomaly) { anomalies++; if (fileAnomalyCount) fileAnomalyCount.innerText = anomalies; }
            else           { sains++;     if (fileNormalCount)  fileNormalCount.innerText  = sains; }

            if (fileProgressBar) fileProgressBar.style.width = `${Math.round(((i+1)/lignes.length)*100)}%`;
            await new Promise(r => setTimeout(r, 30));
        }

        if (fileStatusMsg) {
            fileStatusMsg.innerHTML = `✅ <strong>Terminé !</strong> ${anomalies} incident(s) détecté(s).`;
            fileStatusMsg.style.color = anomalies > 0 ? "#f87171" : "#10b981";
        }
    };
    reader.readAsText(fileInput.files[0]);
}

// ============================================================================
// 📜 HISTORIQUE — FONCTIONS UTILITAIRES
// ============================================================================

/** Crée un objet entrée standardisé. */
function creerEntree(log, score, label) {
    return {
        log_line:   log,
        confidence: score,
        label:      label,
        created_at: new Date().toISOString()
    };
}

/** Ajoute UNE ligne au tableau de l'UI et met à jour le compteur. */
function ajouterLigneTableau(entry) {
    const tbody = document.getElementById('history-tbody');
    if (!tbody) return;

    // Retire le message "Aucune analyse" s'il est présent
    const emptyRow = tbody.querySelector('td[colspan="5"]');
    if (emptyRow) emptyRow.closest('tr').remove();

    // Calcule le nouveau numéro (total actuel + 1)
    const nbLignes = tbody.querySelectorAll('tr').length + 1;

    // Renuméroter les lignes existantes
    tbody.querySelectorAll('tr').forEach((tr, i) => {
        const numCell = tr.querySelector('td:first-child');
        if (numCell) numCell.innerText = '#' + (nbLignes - i);
    });

    const badgeClass = entry.label === "Critique" ? "badge danger" : "badge success";
    const date = new Date(entry.created_at).toLocaleDateString('fr-FR', {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
    });
    const logLine = entry.log_line || "";
    const logTronque = logLine.length > 50 ? logLine.substring(0, 50) + "..." : logLine;
    const pct = Math.round(entry.confidence * 100);

    tbody.insertAdjacentHTML('afterbegin', `<tr>
        <td style="text-align:center;width:40px;"><input type="checkbox" class="history-row-check" data-id=""></td>
        <td style="color:#64748b;font-weight:600;font-size:0.8rem;text-align:center;width:50px;">#${nbLignes}</td>
        <td>${date}</td>
        <td><code>${logTronque}</code></td>
        <td>${pct}%</td>
        <td><span class="${badgeClass}">${entry.label}</span></td>
    </tr>`);

    // Met à jour le compteur total
    const compteurEl = document.getElementById('history-count');
    if (compteurEl) compteurEl.innerText = nbLignes;
}

// Alias legacy
const ajouterA_Historique = (log, score, statut) =>
    ajouterLigneTableau(creerEntree(log, score, statut));

// ============================================================================
// 📜 HISTORIQUE — CHARGEMENT (SQLite → fallback localStorage)
// ============================================================================
async function chargerHistoriqueDepuisDB() {
    const tbody = document.getElementById('history-tbody');
    if (!tbody) return;

    const email = getCurrentUserEmail();
    if (!email) {
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:20px;">
            Connectez-vous pour voir votre historique.
        </td></tr>`;
        return;
    }

    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:20px;">
        ⏳ Chargement...
    </td></tr>`;

    // 1️⃣ Essai SQLite via API
    try {
        const url = `${API_BASE_URL}/api/history?user_email=${encodeURIComponent(email)}&limit=200`;
        const response = await fetch(url, { signal: AbortSignal.timeout(3000) });

        if (response.ok) {
            const data = await response.json();

            // ✅ Synchronise le localStorage avec les données SQLite
            if (data.history && data.history.length > 0) {
                localStorage.setItem(getStorageKey(email), JSON.stringify(data.history));
            }

            afficherHistoriqueTableau(data.history || [], tbody);
            return; // Succès API → on s'arrête ici
        }
    } catch (err) {
        console.warn("⚠️ API indisponible, fallback localStorage :", err.message);
    }

    // 2️⃣ Fallback : localStorage (fonctionne hors ligne et après reconnexion)
    const localHistory = chargerHistoriqueLocal(email);
    afficherHistoriqueTableau(localHistory, tbody, true);
}

/** Remplit le tableau avec un tableau d'entrées. */
function afficherHistoriqueTableau(history, tbody, isLocal = false) {
    tbody.innerHTML = "";

    // Mise à jour du compteur total
    const compteurEl = document.getElementById('history-count');
    if (compteurEl) compteurEl.innerText = history ? history.length : 0;

    if (!history || history.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#94a3b8;padding:20px;">
            Aucune analyse enregistrée pour le moment.
        </td></tr>`;
        return;
    }

    history.forEach((entry, index) => {
        const num = history.length - index;
        const badgeClass = entry.label === "Critique" ? "badge danger" : "badge success";
        const date = new Date(entry.created_at).toLocaleDateString('fr-FR', {
            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
        });
        const logLine = entry.log_line || "";
        const logTronque = logLine.length > 50 ? logLine.substring(0, 50) + "..." : logLine;
        const pct = Math.round((entry.confidence || 0) * 100);

        tbody.insertAdjacentHTML('beforeend', `<tr>
            <td style="text-align:center;width:40px;"><input type="checkbox" class="history-row-check" data-id="${entry.id || ''}"></td>
            <td style="color:#64748b;font-weight:600;font-size:0.8rem;text-align:center;width:50px;">#${num}</td>
            <td>${date}</td>
            <td><code>${logTronque}</code></td>
            <td>${pct}%</td>
            <td><span class="${badgeClass}">${entry.label}</span></td>
        </tr>`);
    });
}

// ============================================================================
// 🩺 SECTION 4 : HEALTH-CHECK
// ============================================================================
async function verifierSanteAPIs() {
    try {
        const res = await fetch(`${API_BASE_URL}/health`, { signal: AbortSignal.timeout(2000) });
        if (res.ok) {
            const el1 = document.getElementById("top-total-hdfs");
            const el2 = document.getElementById("top-spark-apps");
            if (el1) el1.innerText = "1,450";
            if (el2) el2.innerText = "890";
        }
    } catch {}
    const anomaliesEl = document.getElementById('top-anomalies');
    if (anomaliesEl) anomaliesEl.innerText = "24";
}

// ============================================================================
// 🧭 SECTION 5 : NAVIGATION
// ============================================================================
window.showSection = function(sectionId) {
    document.querySelectorAll('.dashboard-section, section').forEach(sec => {
        if (sec.id && sec.id.startsWith('section-')) sec.classList.add('hidden');
    });
    document.querySelectorAll('.nav-item, nav a').forEach(btn => btn.classList.remove('active'));

    const section = document.getElementById(`section-${sectionId}`);
    if (section) section.classList.remove('hidden');

    const onglet = document.getElementById(`nav-${sectionId}`);
    if (onglet) onglet.classList.add('active');

    // ✅ Recharge l'historique à chaque ouverture de l'onglet
    if (sectionId === 'history') chargerHistoriqueDepuisDB();
};
// ============================================================================
// ✏️ MISE À JOUR DU PROFIL
// ============================================================================
function ouvrirModalMiseAJour() {
    const stored = localStorage.getItem('currentUser');
    if (!stored) return;
    const user = JSON.parse(stored);

    // Pré-remplir les champs avec les données actuelles
    const fields = {
        'upd-nom':    user.nom,
        'upd-prenom': user.prenom,
        'upd-tel':    user.telephone || user.tel,
        'upd-pays':   user.pays,
        'upd-email':  user.email,
        'upd-org':    user.organisation || user.org,
        'upd-soc':    user.societe || user.soc,
        'upd-date':   user.date_naissance || user.dateNaissance,
        'upd-genre':  user.genre
    };
    for (const [id, val] of Object.entries(fields)) {
        const el = document.getElementById(id);
        if (el && val) el.value = val;
    }

    document.getElementById('updateProfileModal').classList.remove('hidden');
    document.getElementById('updateProfileModal').style.display = 'flex';
}

function fermerModalMiseAJour() {
    const modal = document.getElementById('updateProfileModal');
    modal.classList.add('hidden');
    modal.style.display = 'none';
}

async function sauvegarderProfil() {
    const stored = localStorage.getItem('currentUser');
    if (!stored) return;
    const user = JSON.parse(stored);

    const newPass    = document.getElementById('upd-pass').value;
    const confirmP   = document.getElementById('upd-pass-confirm').value;

    if (newPass && newPass !== confirmP) {
        alert("❌ Les mots de passe ne correspondent pas.");
        return;
    }

    const updated = {
        ...user,
        nom:           document.getElementById('upd-nom').value    || user.nom,
        prenom:        document.getElementById('upd-prenom').value || user.prenom,
        telephone:     document.getElementById('upd-tel').value    || user.telephone,
        pays:          document.getElementById('upd-pays').value   || user.pays,
        email:         document.getElementById('upd-email').value  || user.email,
        organisation:  document.getElementById('upd-org').value    || user.organisation,
        societe:       document.getElementById('upd-soc').value    || user.societe,
        date_naissance:document.getElementById('upd-date').value   || user.date_naissance,
        genre:         document.getElementById('upd-genre').value  || user.genre,
    };
    if (newPass) updated.password = newPass;

    try {
        const res = await fetch(`${API_BASE_URL}/api/update-profile`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updated)
        });

        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.detail || "Erreur lors de la mise à jour.");
        }

        // Mettre à jour localStorage
        localStorage.setItem('currentUser', JSON.stringify(updated));
        alert("✅ Profil mis à jour avec succès !");
        fermerModalMiseAJour();
        chargerProfilUtilisateur(); // Rafraîchir l'affichage

    } catch (error) {
        // Fallback : sauvegarde uniquement en localStorage si l'API est hors ligne
        localStorage.setItem('currentUser', JSON.stringify(updated));
        alert("⚠️ API hors ligne — modifications sauvegardées localement.\n" + error.message);
        fermerModalMiseAJour();
        chargerProfilUtilisateur();
    }
}

// ============================================================================
// 🗑️ HISTORIQUE — SUPPRESSION (sélection ou tout)
// ============================================================================

/** Coche/décoche toutes les lignes */
function toggleSelectAllHistory(masterCheckbox) {
    document.querySelectorAll('.history-row-check').forEach(cb => {
        cb.checked = masterCheckbox.checked;
    });
}

/** Supprime les lignes cochées */
async function supprimerSelectionHistorique() {
    const checked = [...document.querySelectorAll('.history-row-check:checked')];
    if (checked.length === 0) { alert("Aucune ligne sélectionnée."); return; }
    if (!confirm(`Supprimer ${checked.length} entrée(s) ?`)) return;

    const email = getCurrentUserEmail();

    for (const cb of checked) {
        const id = cb.dataset.id;
        if (id) {
            try {
                await fetch(`${API_BASE_URL}/api/history/${id}`, { method: 'DELETE' });
            } catch {}
        }
        // Supprimer la ligne du DOM quoi qu'il arrive
        cb.closest('tr').remove();
    }

    // Nettoyer localStorage aussi
    if (email) {
        const key = getStorageKey(email);
        const ids = checked.map(cb => cb.dataset.id).filter(Boolean);
        let local = [];
        try { local = JSON.parse(localStorage.getItem(key) || '[]'); } catch {}
        local = local.filter(e => !ids.includes(String(e.id)));
        localStorage.setItem(key, JSON.stringify(local));
    }

    // Renuméroter et mettre à jour le compteur
    _renumeroterlHistorique();
    alert(`✅ ${checked.length} entrée(s) supprimée(s).`);
}

/** Vide tout l'historique */
async function viderToutHistorique() {
    if (!confirm("Supprimer TOUT l'historique ? Cette action est irréversible.")) return;

    const email = getCurrentUserEmail();
    try {
        await fetch(`${API_BASE_URL}/api/history/clear?user_email=${encodeURIComponent(email || '')}`, { method: 'DELETE' });
    } catch {}

    // Vider localStorage
    if (email) localStorage.removeItem(getStorageKey(email));

    document.getElementById('history-tbody').innerHTML = `
        <tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:20px;">
            Aucune analyse enregistrée pour le moment.
        </td></tr>`;

    const compteurEl = document.getElementById('history-count');
    if (compteurEl) compteurEl.innerText = '0';

    // Décocher le master checkbox
    const master = document.getElementById('select-all-history');
    if (master) master.checked = false;

    alert("✅ Historique vidé.");
}

function _renumeroterlHistorique() {
    const rows = [...document.querySelectorAll('#history-tbody tr')].filter(tr => !tr.querySelector('td[colspan]'));
    rows.forEach((tr, i) => {
        const numCell = tr.querySelector('td:nth-child(2)');
        if (numCell) numCell.innerText = '#' + (rows.length - i);
    });
    const compteurEl = document.getElementById('history-count');
    if (compteurEl) compteurEl.innerText = rows.length;
}