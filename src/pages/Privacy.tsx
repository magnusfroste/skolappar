import { Link } from "react-router-dom";
import { PublicNav } from "@/components/PublicNav";
import { PublicFooter } from "@/components/PublicFooter";
import { useClassModeOpen } from "@/hooks/useSettings";
import { SEO } from "@/components/SEO";

const Privacy = () => {
  const classOpen = useClassModeOpen();
  return (
    <>
      <SEO
        title="Integritetspolicy"
        description="Läs om hur skolappar.org hanterar och skyddar dina personuppgifter i enlighet med GDPR."
        url="/integritet"
      />
      
      <div className="min-h-screen bg-background flex flex-col">
        <PublicNav variant="solid" />
        
        <main className="flex-1 container max-w-3xl mx-auto px-4 py-12">
          <article className="space-y-8">
            <p className="text-sm text-muted-foreground">
              Senast uppdaterad: 2026-12-05
            </p>
            
            <h1 className="text-3xl font-bold">Integritetspolicy</h1>
            
            <p className="text-muted-foreground leading-relaxed">
              Din integritet är viktig för oss. Denna policy beskriver hur skolappar.org 
              samlar in, använder och skyddar dina personuppgifter i enlighet med 
              EU:s dataskyddsförordning (GDPR).
            </p>

            <p className="text-muted-foreground leading-relaxed">
              Är du rektor, IT-ansvarig eller dataskyddsombud? Sidan{" "}
              <Link to="/for-skolor" className="text-primary hover:underline">För skolor</Link>{" "}
              säger kort vad som sparas när elever använder apparna.
            </p>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">1. Personuppgiftsansvarig</h2>
              <p className="text-muted-foreground leading-relaxed">
                skolappar.org är personuppgiftsansvarig för behandlingen av dina 
                personuppgifter på denna plattform.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                Kontakt:{" "}
                <a 
                  href="mailto:info@skolappar.org" 
                  className="text-primary hover:underline"
                >
                  info@skolappar.org
                </a>
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">2. Vilka uppgifter vi samlar in</h2>
              <p className="text-muted-foreground leading-relaxed">
                Vi samlar in följande personuppgifter:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1.5 ml-2">
                <li><strong className="text-foreground">E-postadress</strong> – när du tipsar om en app (och frivilligt när du föreslår en idé), för att kunna kontakta dig</li>
                <li><strong className="text-foreground">Tips och idéer</strong> – länk, titel, beskrivning och ditt meddelande</li>
                <li><strong className="text-foreground">Röster</strong> – en slumpmässig identitet som sparas i din webbläsare; vi lagrar bara ett hashvärde av den</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">3. Hur vi använder uppgifterna</h2>
              <p className="text-muted-foreground leading-relaxed">
                Vi använder dina personuppgifter för att:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1.5 ml-2">
                <li>Bekräfta din e-postadress och meddela dig när appen du tipsat om publiceras</li>
                <li>Skicka veckobrev, uppföljningar och nyheter om dina appar – de stänger du av med länken i mejlet</li>
                <li>Berätta när villkoren ändras, och spara vilken version av villkoren du godkände och när</li>
                <li>Kontakta dig vid frågor om appen eller idén du skickat in</li>
                <li>Förhindra missbruk (till exempel för många inskick på kort tid)</li>
                <li>Förbättra och utveckla plattformen</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">4. Rättslig grund</h2>
              <p className="text-muted-foreground leading-relaxed">
                Vi behandlar dina personuppgifter baserat på:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1.5 ml-2">
                <li><strong className="text-foreground">Avtal</strong> – för att hantera tips och idéer du skickar in</li>
                <li><strong className="text-foreground">Berättigat intresse</strong> – för att förbättra plattformen och förhindra missbruk</li>
                <li><strong className="text-foreground">Samtycke</strong> – för frivilliga uppgifter som e-post på idéer</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">5. Lagring och säkerhet</h2>
              <p className="text-muted-foreground leading-relaxed">
                Dina uppgifter lagras säkert hos vår tekniska leverantör inom EU/EES. 
                Vi använder kryptering och säkra anslutningar för att skydda dina data.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                Vi behåller din e-postadress så länge appen eller idén du skickat in finns hos oss.
                Hör av dig så tar vi bort den.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">6. Delning med tredje part</h2>
              <p className="text-muted-foreground leading-relaxed">
                Vi säljer aldrig dina personuppgifter. Vi delar endast uppgifter med:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1.5 ml-2">
                <li>Tekniska leverantörer som hjälper oss driva plattformen: Shipholm (drift, i EU) och Cloudflare (utskick av mejl)</li>
                <li>Myndigheter om vi är skyldiga enligt lag</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">7. Cookies</h2>
              <p className="text-muted-foreground leading-relaxed">
                Det finns inga konton och inga inloggningscookies. Webbläsaren sparar
                lokalt dina inställningar (till exempel mörkt läge) och en slumpmässig
                identitet för dina röster. Vi använder inga reklamcookies.
              </p>
            </section>

            <section id="klasslaget" className="space-y-3 scroll-mt-24">
              <h2 className="text-xl font-semibold">8. Klassläget</h2>
              <p className="text-muted-foreground leading-relaxed">
                En lärare kan starta en lektion på {classOpen ? <a href="/klass" className="text-primary hover:underline">skolappar.org/klass</a> : 'skolappar.org/klass'} utan
                konto och utan e-post. Eleverna loggar inte in och lämnar inga uppgifter. Det här sparas:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1.5 ml-2">
                <li><strong className="text-foreground">Lektionen</strong> – en kod på sex tecken, vilka appar den har och när den slutar. Lärarens nyckel sparas bara som ett hashvärde.</li>
                <li><strong className="text-foreground">Klassens siffror</strong> – per app bara summor: hur många gånger appen öppnats, hur många omgångar som påbörjats och blivit klara, summan av resultaten och antalet ledtrådar. Aldrig en rad per elev, aldrig en IP-adress, aldrig något eleven skrivit.</li>
                <li><strong className="text-foreground">Den senaste minuten</strong> – hur många händelser som kommit, bara i serverns minne.</li>
              </ul>
              <p className="text-muted-foreground leading-relaxed">
                Lektionskoden följer med i appens adress (<code>?klass=…</code>). Kodsnutten i appen läser den en gång och
                håller den bara i minnet – inga cookies, ingen lagring på enheten. Koden är lärarens och pekar ut en lektion, inte ett barn.
                Medelresultatet visas först när minst tre omgångar är klara, så att det inte blir en enskild elevs resultat.
              </p>
              <p className="text-muted-foreground leading-relaxed">
                En lektion tar emot siffror i högst 12 timmar, eller tills läraren avslutar den. Ett dygn efter att den slutat raderas
                lektionen och alla dess siffror. Kvar finns bara hur många lektioner som startats per dag. Lärarens egna länkar till
                pågående lektioner sparas i lärarens webbläsare, inte hos oss. Elevernas och lärarens sidor i klassläget laddar ingen
                webbanalys.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">9. Dina rättigheter</h2>
              <p className="text-muted-foreground leading-relaxed">
                Enligt GDPR har du rätt att:
              </p>
              <ul className="list-disc list-inside text-muted-foreground space-y-1.5 ml-2">
                <li><strong className="text-foreground">Få tillgång</strong> till dina personuppgifter</li>
                <li><strong className="text-foreground">Rätta</strong> felaktiga uppgifter</li>
                <li><strong className="text-foreground">Radera</strong> dina uppgifter ("rätten att bli glömd")</li>
                <li><strong className="text-foreground">Begränsa</strong> behandlingen av dina uppgifter</li>
                <li><strong className="text-foreground">Invända</strong> mot behandling baserad på berättigat intresse</li>
                <li><strong className="text-foreground">Dataportabilitet</strong> – få ut dina uppgifter i maskinläsbart format</li>
              </ul>
              <p className="text-muted-foreground leading-relaxed">
                För att utöva dina rättigheter, kontakta oss på{" "}
                <a 
                  href="mailto:info@skolappar.org" 
                  className="text-primary hover:underline"
                >
                  info@skolappar.org
                </a>
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">10. Klagomål</h2>
              <p className="text-muted-foreground leading-relaxed">
                Om du är missnöjd med hur vi hanterar dina personuppgifter har du rätt 
                att lämna klagomål till{" "}
                <a 
                  href="https://www.imy.se" 
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  Integritetsskyddsmyndigheten (IMY)
                </a>
                .
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">11. Ändringar</h2>
              <p className="text-muted-foreground leading-relaxed">
                Vi kan uppdatera denna policy vid behov. Väsentliga ändringar
                publiceras på den här sidan.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-xl font-semibold">12. Kontakt</h2>
              <p className="text-muted-foreground leading-relaxed">
                Har du frågor om denna integritetspolicy? Kontakta oss på{" "}
                <a 
                  href="mailto:info@skolappar.org" 
                  className="text-primary hover:underline"
                >
                  info@skolappar.org
                </a>
              </p>
            </section>
          </article>
        </main>
        
        <PublicFooter />
      </div>
    </>
  );
};

export default Privacy;