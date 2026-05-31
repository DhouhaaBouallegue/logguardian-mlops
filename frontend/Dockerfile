# Étape 1 : Utiliser l'image officielle Nginx stable et légère
FROM nginx:alpine

# Étape 2 : Copier tous les fichiers du dossier frontend vers le répertoire public de Nginx
COPY . /usr/share/nginx/html/

# Étape 3 : Exposer le port 80 (le port par défaut de Nginx)
EXPOSE 80

# Étape 4 : Démarrer Nginx en arrière-plan
CMD ["nginx", "-g", "daemon off;"]