using System;
using System.Collections.Generic;
using System.Net;
using System.Linq;
namespace Khrushchak {
public static class SelfTest {
 static int count;static void Check(bool ok,string name){if(!ok)throw new Exception("TEST FAILED: "+name);count++;Console.WriteLine("PASS "+name);}
 public static void Run(){
  Check(App.SafeUrl("https://example.org/rules")=="https://example.org/rules","public https URL");
  foreach(var u in new[]{"http://example.org","javascript:alert(1)","https://127.0.0.1/","https://169.254.169.254/","https://user:pass@example.org","https://example.org:8080/","https://service.local/"})Check(App.SafeUrl(u)=="","reject "+u);
  foreach(var ip in new[]{"127.0.0.1","10.0.0.1","172.16.0.5","192.168.1.1","169.254.169.254","::1","fc00::1","::ffff:127.0.0.1"})Check(!App.PublicAddress(IPAddress.Parse(ip)),"private address "+ip);
  Check(App.PublicAddress(IPAddress.Parse("8.8.8.8")),"public IPv4");
  var e=App.FromHtml("<html><title>A &amp; B</title><script type=\"application/ld+json\">{\"@type\":\"Event\",\"name\":\"Bio Test\",\"startDate\":\"2027-03-01T10:00:00Z\",\"endDate\":\"2027-03-02\",\"eventAttendanceMode\":\"https://schema.org/OnlineEventAttendanceMode\",\"description\":\"bioinformatics\",\"offers\":{\"price\":\"0\",\"priceCurrency\":\"EUR\"}}</script></html>","https://example.org/event","","");
  Check(e.name=="Bio Test"&&e.start=="2027-03-01"&&e.end=="2027-03-02","JSON-LD event and dates");
  Check(e.format=="online"&&e.price=="free"&&e.status=="partial","explicit mode and zero price");
  Check(e.facts["flight"].text=="Не указано"&&e.facts["flight"].url=="","missing travel not invented");
  var no=App.FromHtml("<title>No fee information</title>","https://example.org/unknown","","");Check(no.price=="unknown"&&no.start=="","absence is unknown");
  var paid=App.FromHtml("<script type='application/ld+json'>{\"@graph\":[{\"@type\":\"Event\",\"name\":\"Paid\",\"offers\":{\"price\":1750,\"priceCurrency\":\"USD\"}}]}</script>","https://example.org/paid","","");Check(paid.price=="paid","nested graph and paid fee");
  no.sources.Add(new Source{url="https://fabricated.example/rules"});App.Put(no,"flight","Everything covered","https://fabricated.example/rules");App.Put(no,"dates","2028-01-01","https://fabricated.example/rules");no.start="2028-01-01";
  App.Normalize(no,new HashSet<string>{"https://example.org/unknown"});Check(no.sources.Count==1&&no.facts["flight"].url==""&&no.facts["flight"].text=="Не подтверждено найденными источниками"&&no.start=="","ungrounded source and dates removed");
  var response=App.Parse<Dictionary<string,object>>("{\"output\":[{\"type\":\"web_search_call\",\"action\":{\"type\":\"search\",\"sources\":[{\"type\":\"url\",\"url\":\"https://example.org/rules\"}]}},{\"type\":\"message\",\"content\":[{\"type\":\"output_text\",\"text\":\"test\",\"annotations\":[{\"type\":\"url_citation\",\"url\":\"https://example.org/event\"}]}]}]}");
  Check(App.OutputText(response)=="test"&&App.SourceUrls(response).Count==2,"Responses output and citation parsing");
  Check(App.Clean("a<script>evil</script><b> &amp; b</b>")=="a & b","clean page content");
  string russian="<meta charset='windows-1251'><title>БиоХак: прокачай аграрную науку</title>";
  byte[] legacy=System.Text.Encoding.GetEncoding(1251).GetBytes(russian);
  Check(App.DecodePage(legacy,"text/html; charset=utf-8")==russian,"Windows-1251 meta overrides incorrect UTF-8 header");
  Check(App.DecodePage(System.Text.Encoding.UTF8.GetBytes("Биология и экология"),"text/html; charset=windows-1251")=="Биология и экология","valid UTF-8 survives stale legacy header");
  Check(App.DecodePage(System.Text.Encoding.Unicode.GetPreamble().Concat(System.Text.Encoding.Unicode.GetBytes("Биология")).ToArray(),"text/html")=="Биология","UTF-16 BOM");
  var plain=App.FromHtml("<title>Bio Hackathon 2027</title><p>Undergraduate students aged 18 or over can apply.</p><p>Registration deadline: 7 December 2026.</p><p>Participation is free.</p><p>Travel costs and accommodation are paid by participants.</p><p>Teams of 3 to 5 participants.</p><footer>Registration fee: 999 USD unrelated footer</footer>","https://example.org/plain","","");
  Check(plain.facts["deadline"].url!=""&&plain.facts["audience"].url!=""&&plain.facts["teamSize"].url!="","ordinary HTML facts without JSON-LD");
  Check(plain.facts["flight"].text.Contains("paid by participants")&&plain.price=="unknown","text extraction preserves negation and does not invent price filter");
  bool blocked=false;try{App.FromHtml("<title>One moment, please...</title>","https://example.org/blocked","","");}catch{blocked=true;}Check(blocked,"challenge page is not a successful event");
  Check(App.LinkUrl(" http://example.org/Event ")=="https://example.org/Event","saved link upgrades HTTP and trims whitespace");
  Check(App.LinkKey("https://example.org/Event#details")==App.LinkKey("https://example.org/Event#faq"),"saved link deduplicates fragments");
  Check(App.LinkKey("https://example.org/Event")!=App.LinkKey("https://example.org/event"),"saved link preserves case-sensitive paths");
  Check(App.LinkUrl("javascript:alert(1)")==""&&App.LinkUrl("https://127.0.0.1/")=="","unsafe saved links rejected");
  Console.WriteLine("TOTAL "+count+" checks passed");
 }
}
}
