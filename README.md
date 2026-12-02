# On graille ?

Une application web pour tirer un snack au hasard à Lyon, dans la métropole et dans les environs. Choisis un point de départ et un rayon, parcours l’annuaire par commune et garde tes notes et avis dans ton navigateur.

## Lancer en local

Sers le dossier depuis un serveur HTTP, par exemple avec `python -m http.server 8000`, puis ouvre `http://localhost:8000`. Aucun build ni clé API ne sont nécessaires.

## Données

- L’annuaire s’appuie sur les établissements nommés dans [OpenStreetMap](https://www.openstreetmap.org/copyright), sous licence ODbL. Il couvre la Métropole de Lyon et un rayon de 20 km depuis Bellecour. La couverture dépend des adresses recensées.
- À Saint-Fons, l’annuaire inclut aussi trois adresses vérifiées sur les sites des établissements. [Régal Kebab](https://regalkebab-saint-fons.eatbu.com/?lang=fr), [Pizzeria Salam](https://pizzeria-restauration-rapide-salam-restaurant-saint-fons.eatbu.com/?lang=fr), [Urban Cook](https://urban-cook-restaurant-saint-fons.eatbu.com/?lang=fr).
- La recherche d’adresses utilise le [service de géocodage de la Géoplateforme](https://data.geopf.fr/geocodage/search). La carte utilise Leaflet.
- Les avis sont locaux à chaque navigateur et à chaque adresse du site.
- [Icône de burger par Made by Made Premium sur Flaticon](https://www.flaticon.com/free-icon/hamburger_12133857).
