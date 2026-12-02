# On graille ?

Une application web pour tirer un snack au hasard dans la Métropole de Lyon. Choisis un point de départ et un rayon, parcours l’annuaire par commune et garde tes notes et avis dans ton navigateur.

## Lancer en local

Sers le dossier depuis un serveur HTTP, par exemple avec `python -m http.server 8000`, puis ouvre `http://localhost:8000`. Aucun build ni clé API ne sont nécessaires.

## Données

- L’annuaire s’appuie sur les établissements de restauration rapide nommés dans [OpenStreetMap](https://www.openstreetmap.org/copyright), sous licence ODbL. La couverture dépend des adresses recensées.
- La recherche d’adresses utilise le [service de géocodage de la Géoplateforme](https://data.geopf.fr/geocodage/search). La carte utilise Leaflet.
- Les avis sont locaux à chaque navigateur et à chaque adresse du site.
