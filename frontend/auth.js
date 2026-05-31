// ============================================================================
// 🌐 CONFIGURATION
// ============================================================================
const AUTH_API_URL = "http://localhost:8000";

// ============================================================================
// 🧭 BASCULEMENT CONNEXION / INSCRIPTION
// ============================================================================
window.toggleAuth = function(type) {
    const loginSection = document.getElementById('loginSection');
    const signupForm   = document.getElementById('signupForm');
    const loginTab     = document.getElementById('loginTab');
    const signupTab    = document.getElementById('signupTab');
    if (!loginSection || !signupForm) return;

    if (type === 'signup') {
        loginSection.style.display = 'none';
        signupForm.style.display   = 'block';
        signupForm.classList.remove('hidden');
        signupTab.classList.add('active');
        loginTab.classList.remove('active');
    } else {
        loginSection.style.display = 'block';
        signupForm.style.display   = 'none';
        loginTab.classList.add('active');
        signupTab.classList.remove('active');
    }
};

document.addEventListener('DOMContentLoaded', () => {
    window.toggleAuth('login');
});

// ============================================================================
// 🚀 INSCRIPTION
// ============================================================================
const signupForm = document.getElementById('signupForm');
if (signupForm) {
    signupForm.addEventListener('submit', async function(e) {
        e.preventDefault();

        const password        = document.getElementById('reg-pass').value;
        const confirmPassword = document.getElementById('reg-pass-confirm').value;

        if (password !== confirmPassword) {
            alert("❌ Les mots de passe ne correspondent pas !");
            return;
        }

        const userData = {
            nom:           document.getElementById('reg-nom').value,
            prenom:        document.getElementById('reg-prenom').value,
            telephone:     document.getElementById('reg-tel').value,
            pays:          document.getElementById('reg-pays').value,
            email:         document.getElementById('reg-email').value,
            organisation:  document.getElementById('reg-org').value,
            societe:       document.getElementById('reg-soc').value,
            date_naissance:document.getElementById('reg-date').value,
            genre:         document.getElementById('reg-genre').value,
            password:      password
        };

        try {
            const response = await fetch(`${AUTH_API_URL}/api/register`, {
                method:  'POST',
                headers: { 'Content-Type': 'application/json' },
                body:    JSON.stringify(userData)
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.detail || "Erreur lors de l'inscription");
            }

            localStorage.setItem('currentUser', JSON.stringify(userData));
            alert("✅ Inscription réussie !");
            window.location.href = 'dashboard.html';
        } catch (error) {
            alert("❌ " + error.message);
        }
    });
}

// ============================================================================
// 🔑 CONNEXION — email OU téléphone dans un seul champ
// ============================================================================
async function faireConnexion() {
    const identifier = document.getElementById('login-identifier').value.trim();
    const password   = document.getElementById('login-pass').value;

    if (!identifier) {
        alert("❌ Veuillez saisir votre email ou numéro de téléphone.");
        return;
    }
    if (!password) {
        alert("❌ Veuillez saisir votre mot de passe.");
        return;
    }

    const isEmail = identifier.includes('@');
    const payload = isEmail
        ? { email: identifier, password: password }
        : { telephone: identifier, password: password, email: "" };

    // ── Essai connexion via API ──
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 4000); // 4s timeout

        const response = await fetch(`${AUTH_API_URL}/api/login`, {
            method:  'POST',
            headers: { 'Content-Type': 'application/json' },
            body:    JSON.stringify(payload),
            signal:  controller.signal
        });
        clearTimeout(timeout);

        if (response.ok) {
            const data = await response.json();
            localStorage.setItem('currentUser', JSON.stringify(data.user));
            window.location.href = 'dashboard.html';
            return;
        }

        // Erreur métier (mauvais mot de passe, etc.)
        const errData = await response.json().catch(() => ({}));
        alert("❌ " + (errData.detail || "Identifiants incorrects."));
        return;

    } catch (err) {
        // API hors ligne ou timeout → fallback localStorage
        console.warn("API indisponible, vérification locale :", err.message);
    }

    // ── Fallback : vérification dans localStorage ──
    const stored = localStorage.getItem('currentUser');
    if (stored) {
        try {
            const localUser = JSON.parse(stored);
            const matchEmail = isEmail && localUser.email === identifier;
            const matchPhone = !isEmail && localUser.telephone === identifier;

            if ((matchEmail || matchPhone) && localUser.password === password) {
                // Connexion locale réussie
                window.location.href = 'dashboard.html';
                return;
            }
        } catch {}
    }

    // ── Aucune correspondance trouvée ──
    alert("❌ API hors ligne et aucun compte local trouvé.\nVérifiez que votre serveur FastAPI tourne sur le port 8000.");
}

// Permettre la soumission avec la touche Entrée
document.addEventListener('DOMContentLoaded', function() {
    const passInput = document.getElementById('login-pass');
    if (passInput) {
        passInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') faireConnexion();
        });
    }
    const idInput = document.getElementById('login-identifier');
    if (idInput) {
        idInput.addEventListener('keydown', function(e) {
            if (e.key === 'Enter') faireConnexion();
        });
    }
});