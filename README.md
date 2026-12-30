# ODC Live Usage Dashboard

Lokaal dashboard voor het verbruik per asset in OutSystems Developer Cloud (ODC), per omgeving.

## Nodig

- Node.js 18 of nieuwer (geen externe pakketten)
- Een API-client in de ODC Portal (Management > Govern > API clients) met leesrechten op
  de stages die je wilt bekijken

## Starten

```
node server.mjs
```

Vul het domein van je ODC Portal, de client ID en het client secret in en open http://localhost:4318.
Het secret wordt niet opgeslagen. De server luistert alleen op 127.0.0.1.

Je kunt de vragen overslaan met de omgevingsvariabelen `ODC_DOMAIN`, `ODC_CLIENT_ID` en
`ODC_CLIENT_SECRET`. Met `PORT` kies je een andere poort.

## Gegevens bewaren (Windows)

```
powershell -ExecutionPolicy Bypass -File start.ps1
```

De eerste keer vraagt het script de gegevens en bewaart ze in `.odc-dashboard.xml` in je
gebruikersmap, met het secret versleuteld voor jouw Windows-account. Met `-Reset` voer je ze
opnieuw in.

## Certificaatfout

Krijg je `UNABLE_TO_VERIFY_LEAF_SIGNATURE`, start dan met `node --use-system-ca server.mjs`
(recente Node-versie) of gebruik `start.ps1`, dat dit zelf instelt.

## Demomodus

`haal-usage-op.ps1` bewaart een respons als `usage-by-asset.json` en, als je de environment key
leeg laat, de omgevingen als `environments.json`. Daarna toont `node server.mjs --demo` die data.
Beide bestanden staan in `.gitignore`.

## Gebruikte API's

- `GET /api/portfolios/v2/environments` (terugval: v1)
- `GET /api/subscription/v1/environments/{environmentKey}/entitlements/usage/by-asset`

## Goed om te weten

- Compute replicas en custom code zijn maxima en worden niet opgeteld.
- Voor die meetwaarden geeft de API alleen ID's; het dashboard zoekt de naam op bij de andere meetwaarden.
- Het font New Black zit niet in deze repository. Zet het als `public/newblack-medium.woff2` neer
  als je het wilt gebruiken.
