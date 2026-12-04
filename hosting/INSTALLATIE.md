# MulderNav 0.80 op nav.eetbijmulders.nl

Dit pakket bevat de zelfstandige website voor PHP/MySQL. Node.js en Render zijn voor de nieuwe installatie niet nodig. Dezelfde interface, routeplanning, voertuigen, accounts, ritten, bonnen, meldingen, bedrijven en werkbonnen gebruiken de PHP-API op jouw eigen domein.

## 1. Subdomein en HTTPS

Maak in Hestia het webdomein `nav.eetbijmulders.nl` aan en activeer een geldig HTTPS-certificaat, bijvoorbeeld via Let's Encrypt. Het DNS-record moet naar jouw hostingserver wijzen. Open daarna `https://nav.eetbijmulders.nl`.

Gebruik PHP 8.2 of nieuwer met `pdo_mysql`, `curl`, `dom` en `sodium`. Gebruik MySQL 8 of MariaDB 10.6 of nieuwer met InnoDB. Externe HTTPS-verzoeken moeten toegestaan zijn voor adreszoeken, routeberekeningen, kaarttegels en NDW-verkeer.

## 2. Bestanden plaatsen

Plaats de **inhoud** van `public_html` in de documentmap van dit subdomein. Plaats de map `private` daarnaast, één niveau hoger. In Hestia is dat doorgaans:

```text
/home/JOUW_GEBRUIKER/web/nav.eetbijmulders.nl/public_html/
/home/JOUW_GEBRUIKER/web/nav.eetbijmulders.nl/private/
```

De PHP-API verwacht precies deze onderlinge ligging. De configuratie, cache en gegevenskopieën staan zo buiten de publieke documentmap. Upload ook `.htaccess` en `.user.ini`; je FTP-programma kan bestanden met een punt verbergen. De API werkt ook zonder URL-rewrites via `/api/index.php?route=...`.

Geef de PHP-gebruiker schrijfrechten op `private/cache`. Meestal zijn dezelfde eigenaar als de website en maprechten 700 of 750 voldoende.

## 3. MySQL instellen

Maak een lege MySQL-database en databasegebruiker aan. Vul in `private/config.php` de databasehost, databasenaam, gebruikersnaam en het wachtwoord in. `localhost` is bij veel Hestia-installaties juist; gebruik anders de hostnaam die je provider opgeeft.

Het downloadpakket bevat een eigen willekeurige `install_key` in `private/config.php`. Die sleutel gebruik je eenmalig op de installatiepagina. Een broncodecheckout bevat alleen `config.example.php`; kopieer die eerst naar `config.php` en vul zelf een willekeurige sleutel van minimaal 24 tekens in.

## 4. Bestaande gegevens meenemen

Wil je je huidige accounts, voertuigen, ritten, bonnen en bedrijfsgegevens meenemen? Open de bestaande testwebsite, log in als beheerder en ga naar **Instellingen → Verhuizen naar je eigen hosting → Download complete verhuiskopie**. Bevestig je huidige beheerderswachtwoord. Sla open concepten eerst op.

Deze JSON-kopie bevat privégegevens en wachtwoordhashes. Bewaar hem privé. Er komen geen actieve sessies, herstelcodes of live gedeelde posities mee.

Open op je eigen domein **https://nav.eetbijmulders.nl/install.php** en kies **Bestaande MulderNav-gegevens importeren**. Vul de installatiesleutel in en selecteer de JSON-kopie. Doe dit vóór je een nieuw beheeraccount maakt: importeren kan alleen in een lege installatie. De bestaande wachtwoorden blijven werken; bij de eerste aanmelding worden oude scrypt-hashes vernieuwd.

Wil je juist helemaal opnieuw beginnen? Gebruik het gewone formulier om een nieuw beheeraccount te maken. Dat account heeft direct beheerdersrechten, inclusief het instellen van voertuigtoegang en pakketten.

Na afronding verwijder je `public_html/install.php`. Bewaar `private/config.php` privé. De installatie overschrijft geen bestaande gebruikers.

## 5. Controleren

Open `https://nav.eetbijmulders.nl/api/index.php?route=health`. Na een afgeronde installatie bevat het antwoord `app: MulderNav`, `runtime: php`, `database: true`, `installed: true` en jouw domein als `origin`.

Controleer vervolgens in de website: aanmelden, het actieve voertuig, pontinstelling, een route, een opgeslagen rit en een uitgave met bon. Maak regelmatig een databaseback-up. In `schema.sql` staat het kleine databaseschema; de installatiepagina maakt dit automatisch aan.

De openbare route- en verkeersdiensten blijven externe gegevensbronnen. Hun kaartdekking en beschikbaarheid bepalen mede het resultaat. De extra Merwedebrug-regel is voor vrachtwagens en touringcars gecontroleerd op 4 december 2026. Wijzigingen aan die afsluiting vragen een bijgewerkte regel; het is geen volledige landelijke database met alle verboden.

## 6. Android 0.80 en Android Auto

De telefoon-app en Android Auto zijn aangepast voor `https://nav.eetbijmulders.nl`, inclusief de PHP-API, toegestane oorsprong, cookies en gesproken instructies.

Installeer de update bij voorkeur vanuit de bestaande Google Play-test. Voltooi eerst de installatie op je eigen hosting. Sluit MulderNav daarna volledig af en open de app opnieuw. De app controleert via HTTPS of jouw PHP-installatie en database klaar zijn en schakelt dan over. Daarna gebruikt hij uitsluitend jouw eigen hosting. Als de nieuwe installatie nog niet klaar is, blijft deze overgangsversie in die appsessie de bestaande testomgeving gebruiken. Tijdens een sessie verandert de server niet.

Op het nieuwe domein meld je je één keer opnieuw aan. Voor behoud van bestaande accounts en voertuigprofielen is de import uit stap 4 nodig. Browseropslag en ongesynchroniseerde concepten van het oude domein worden niet automatisch naar een ander domein verplaatst.

Het meegeleverde APK is voor rechtstreekse installatie op een telefoon. Het gebruikt de privé-uploadsleutel als ondertekening; Google Play ondertekent distributies met een andere sleutel. Een directe APK kan daardoor een via Play geïnstalleerde versie niet overschrijven. Voor Android Auto gebruik je de Google Play-testinstallatie. Een lokale APK-installatie is op zichzelf onvoldoende voor de Android Auto-appkiezer.

## Onderhoud

Bewaar je MySQL-gegevens en de privé-uploadsleutel afzonderlijk en privé. De uploadsleutel en het wachtwoord zijn niet in dit websitepakket opgenomen. De Android-broncode staat in `android-broncode`; een toekomstige Android-update gebruikt een hoger versienummer en dezelfde pakketnaam `nl.muldernav.test`.

Voor grotere gegevensbestanden kan de hosting meer geheugen of een hogere MySQL `max_allowed_packet` nodig hebben. De meegeleverde `.user.ini` vraagt 256 MB PHP-geheugen en uploads tot 24 MB aan; de provider bepaalt de bovengrens. De installateur accepteert een migratiebestand tot 20 MB.
