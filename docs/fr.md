# Vattenfall Nederland

Prix dynamiques de l'électricité et coût d'un contrat dynamique Vattenfall aux Pays-Bas.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Vattenfall Nederland** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

Ni compte ni clé : les prix horaires du marché néerlandais viennent de l'API gratuite EnergyZero (cloud). Renseignez les conditions de votre contrat :

- **Majoration du fournisseur** (EUR/kWh, hors TVA) : ajoutée au prix du marché. Reprenez-la de votre contrat ; elle peut être négative pour une remise.
- **TVA** (%) : 21 en général.
- **Prix bas** et **Prix élevé** (EUR/kWh, TVA incluse) : ils répartissent les prix en niveaux bas, normal et élevé.
- **Intervalle de rafraîchissement** : fréquence d'actualisation des prix (une minute minimum).

Le bouton **Tester le service de prix** vérifie que les prix sont joignables.

## Utilisation

L'intégration propose l'appareil **Vattenfall dynamic tariff** : le prix actuel, celui du quart d'heure suivant et la moyenne du jour, en EUR/kWh. Ajoutez-le depuis l'onglet Découverte, puis utilisez-le dans les tableaux de bord, graphiques et scènes.

**Contrat dynamique.** Dans l'assistant des contrats d'énergie de Gladys, choisissez le modèle **Contrat dynamique Vattenfall**. Votre propre compteur dans Gladys (lecteur P1, prise connectée...) mesure la consommation ; l'intégration valorise chaque demi-heure au prix du marché de cet instant, plus la majoration et la TVA. Les prix du marché alimentent aussi le calendrier tarifaire `spot-nl`.

**Limites.** L'intégration ne se connecte pas à votre compte Vattenfall : la consommation vient de votre compteur, et le montant facturé peut différer légèrement de l'estimation (frais fixes, taxe énergie, arrondis). Les prix du lendemain apparaissent dans l'après-midi, une fois publiés.

## Scènes et tableaux de bord

- Déclencheur **Niveau de prix changé** : se déclenche quand le prix passe au niveau bas, normal ou élevé. Filtrez sur le nouveau niveau ; les variables sont `level`, `previous_level`, `price` et `next_price`.
- Action **Actualiser les prix** : recharge les prix maintenant. Sorties : `current_price`, `level`.
- Action **Trouver les heures les moins chères** : trouve la plage de 0,25 à 12 heures la moins chère à partir de maintenant. Sorties : `found`, `start_time`, `end_time`, `starts_in_minutes`, `average_price`. Pratique pour lancer un lave-vaisselle ou une charge de voiture.
- Widget **Prix de l'électricité** : prix actuel en direct, niveau, quart d'heure suivant, deux meilleures heures et bouton d'actualisation.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/gboulvin/gladys-vattenfall-nederland/issues).
