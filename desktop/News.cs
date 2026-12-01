using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Threading.Tasks;
using System.Text.RegularExpressions;

namespace Khrushchak {
public class DiscoverySource {
 public string id="",name="",url="",category="",description="",kind="website",reader="",evidence="",feedUrl="",scope="itmo",verification="",verifiedAt="";public bool auto=false;
}
public class DiscoveryItem {
 public string url="",title="",text="",published="",sourceId="",sourceName="",sourceUrl="",eventUrl="",eventId="",error="",seenAt="";public bool isEvent=false,directEvent=false;
 public string eventType="",start="",end="",deadline="";
 public bool articleChecked=false;
}
public class DiscoveryState {
 public bool enabled=true;public int intervalHours=6;public string eventMode="all",lastAttempt="",lastCompleted="",nextCheckAt="",runId="",runningUntil="",lastError="";
 public List<string> selected=null,sourceFavorites=new List<string>();public List<DiscoverySource> customSources=new List<DiscoverySource>();public List<DiscoveryItem> items=new List<DiscoveryItem>();
 public List<Dictionary<string,object>> sourceResults=new List<Dictionary<string,object>>();public int lastAdded=0,lastFound=0;
}
public partial class App {
 static List<DiscoverySource> DiscoverySources(){return Parse<List<DiscoverySource>>(Resource("discovery-sources.json")).Concat(state.news.customSources).ToList();}
 static void EnsureDiscovery(){if(state.news==null)state.news=new DiscoveryState();if(state.news.selected==null)state.news.selected=DiscoverySources().Where(s=>s.auto).Select(s=>s.id).ToList();}
 public static string DiscoveryKey(string url){string safe=LinkUrl(url);if(safe=="")return "";var u=new UriBuilder(safe);u.Fragment="";string query=u.Query.TrimStart('?');u.Query=String.Join("&",query.Split('&').Where(x=>x!=""&&!Regex.IsMatch(x,@"^(utm_[^=]*|gclid|fbclid|msclkid)=",RegexOptions.IgnoreCase)));if(u.Host=="t.me")u.Path=Regex.Replace(u.Path,@"^/s/","/").ToLowerInvariant();return u.Uri.AbsoluteUri.TrimEnd('/');}
 static bool DiscoveryDue(string value){DateTime parsed;return !DateTime.TryParse(value,null,System.Globalization.DateTimeStyles.RoundtripKind,out parsed)||parsed.ToUniversalTime()<=DateTime.UtcNow;}
 static void CheckDiscoveryRun(string id){if(id==""||id!=state.news.runId||DiscoveryDue(state.news.runningUntil))throw new Exception("Проверка новостей уже завершена или прервана. Можно запустить снова.");}
 static string DiscoveryArticleUrl(DiscoverySource source,string requested){
  if(requested=="")return source.feedUrl;
  string articleUrl=SafeUrl(requested);
  if(articleUrl==""||source.reader=="telegram")throw new Exception("Нужна публичная ссылка на публикацию выбранного сайта.");
  var origin=new Uri(articleUrl).GetLeftPart(UriPartial.Authority);
  if(!new[]{source.url,source.feedUrl}.Any(address=>new Uri(address).GetLeftPart(UriPartial.Authority)==origin))
   throw new Exception("Публикация должна находиться на выбранном сайте.");
  return articleUrl;
 }
 static void ApplyDiscoveryEvidence(Event e,DiscoveryItem item){
  if(DiscoveryEventTypes.ContainsKey(item.eventType)){e.type=item.eventType;Put(e,"type",DiscoveryEventTypes[item.eventType],item.url);}
  if(e.start==""&&item.start!=""){
   e.start=item.start;
   if(String.CompareOrdinal(item.end,item.start)>=0)e.end=item.end;
   Put(e,"dates",e.start+(e.end!=""?" — "+e.end:""),item.url);
  }
  if(e.deadline==""&&item.deadline!=""){e.deadline=item.deadline;Put(e,"deadline",item.deadline,item.url);}
 }
 static readonly Dictionary<string,string> DiscoveryEventTypes=new Dictionary<string,string>{
  {"hackathon","Хакатон"},{"olympiad","Олимпиада"},{"competition","Конкурс / соревнование"},{"conference","Конференция / симпозиум"},
  {"seminar","Семинар / лекция"},{"education","Школа / интенсив"},{"event","Мероприятие"}
 };
 static async Task HandleDiscovery(string action,Dictionary<string,object> body,LocalResponse response){
  lock(Gate)EnsureDiscovery();
  if(action=="news-state"){lock(Gate)Reply(response,new{config=state.news,sources=DiscoverySources()});return;}
  if(action=="news-settings"){
   lock(Gate){var n=state.news;n.enabled=Get(body,"enabled")=="True"||Get(body,"enabled")=="true";int hours;if(!Int32.TryParse(Get(body,"intervalHours"),out hours)||!new[]{1,6,12,24}.Contains(hours))throw new Exception("Интервал: 1, 6, 12 или 24 часа.");n.intervalHours=hours;
    string mode=Get(body,"eventMode")=="all"?"all":"competitions";
    if(n.eventMode!=mode)foreach(var item in n.items.Where(item=>item.eventId==""))item.articleChecked=false;
    n.eventMode=mode;
    var valid=new HashSet<string>(DiscoverySources().Where(x=>x.reader!="").Select(x=>x.id));var selected=body.ContainsKey("selected")?Parse<List<string>>(Dump(body["selected"])):n.selected;n.selected=selected.Where(valid.Contains).Distinct().Take(25).ToList();n.nextCheckAt="";if(!n.enabled){n.runId="";n.runningUntil="";}Save();Reply(response,new{ok=true});}return;
  }
  if(action=="news-source-add"){
   string url=LinkUrl(Get(body,"url")),name=Short(Get(body,"name"),160);if(url==""||String.IsNullOrWhiteSpace(name))throw new Exception("Нужны название и публичная HTTPS-ссылка.");string reader=Get(body,"reader")=="rss"?"rss":"html",kind="website",feed=url;var uri=new Uri(url);
   if(uri.Host=="t.me"){var match=Regex.Match(uri.AbsolutePath,@"^/(?:s/)?([A-Za-z][A-Za-z0-9_]{3,})/?$");if(!match.Success)throw new Exception("Для автосбора укажи публичный Telegram-канал вида https://t.me/channel, без приглашения или номера поста.");url="https://t.me/"+match.Groups[1].Value;feed="https://t.me/s/"+match.Groups[1].Value;reader="telegram";kind="telegram";}
   lock(Gate){if(DiscoverySources().Any(s=>DiscoveryKey(s.url)==DiscoveryKey(url)))throw new Exception("Этот источник уже есть в справочнике.");if(state.news.customSources.Count>=100)throw new Exception("Можно добавить до 100 своих источников.");var source=new DiscoverySource{id="custom-"+Guid.NewGuid().ToString("N"),name=name,url=url,feedUrl=feed,reader=reader,kind=kind,category="Мои источники",scope=Get(body,"scope")=="global"?"global":"itmo",verification="Добавлен пользователем; принадлежность не проверена",verifiedAt=""};state.news.customSources.Add(source);if(state.news.selected.Count<25)state.news.selected.Add(source.id);Save();Reply(response,new{ok=true,id=source.id});}return;
  }
  if(action=="news-source-favorite"){lock(Gate){string id=Get(body,"id");if(!DiscoverySources().Any(x=>x.id==id))throw new Exception("Источник не найден.");if(state.news.sourceFavorites.Contains(id))state.news.sourceFavorites.Remove(id);else state.news.sourceFavorites.Add(id);Save();Reply(response,new{ok=true});}return;}
  if(action=="news-cancel"){lock(Gate){state.news.runId="";state.news.runningUntil="";Save();Reply(response,new{ok=true});}return;}
  if(action=="news-begin"){
   lock(Gate){var n=state.news;bool force=Get(body,"force")=="True"||Get(body,"force")=="true";if(n.runId!=""&&!DiscoveryDue(n.runningUntil)){Reply(response,new{skipped=true,reason="running"});return;}if(!force&&(!n.enabled||!DiscoveryDue(n.nextCheckAt))){Reply(response,new{skipped=true,reason="not-due"});return;}if(!n.selected.Any()&&Get(body,"single")!="True"&&Get(body,"single")!="true")throw new Exception("Выбери хотя бы один источник в настройках новостей.");n.runId=Guid.NewGuid().ToString("N");n.lastAttempt=DateTime.UtcNow.ToString("o");n.runningUntil=DateTime.UtcNow.AddMinutes(15).ToString("o");n.nextCheckAt=DateTime.UtcNow.AddMinutes(15).ToString("o");n.lastError="";Save();Reply(response,new{skipped=false,runId=n.runId,config=n,sources=DiscoverySources().Where(s=>n.selected.Contains(s.id)&&s.reader!="").ToList()});}return;
  }
  if(action=="news-fetch"){
   DiscoverySource source;lock(Gate){CheckDiscoveryRun(Get(body,"runId"));source=DiscoverySources().FirstOrDefault(s=>s.id==Get(body,"sourceId")&&state.news.selected.Contains(s.id));}
   if(source==null||source.reader=="")throw new Exception("Источник не выбран для чтения.");
   string target=DiscoveryArticleUrl(source,Get(body,"articleUrl")),html=await Download(target);
   Reply(response,new{body=html,url=target});return;
  }
  if(action=="news-item"){
   var item=Parse<DiscoveryItem>(Dump(body["item"]));item.url=SafeUrl(item.url);item.eventUrl=SafeUrl(item.eventUrl);item.title=Short(Clean(item.title),250);item.text=Short(Clean(item.text),1400);item.published=Short(item.published,50);item.seenAt=DateTime.UtcNow.ToString("o");
   item.error=Short(Clean(item.error),300);item.eventType=Short(item.eventType,20);
   item.start=DatePart(item.start);item.end=DatePart(item.end);item.deadline=DatePart(item.deadline);
   DiscoverySource source;lock(Gate){CheckDiscoveryRun(Get(body,"runId"));source=DiscoverySources().FirstOrDefault(s=>s.id==item.sourceId);}if(source==null||item.url==""||item.title=="")throw new Exception("У новости нет допустимого адреса или источника.");item.sourceName=source.name;item.sourceUrl=source.url;
   DiscoveryItem old;lock(Gate){old=state.news.items.FirstOrDefault(x=>DiscoveryKey(x.url)==DiscoveryKey(item.url));if(old!=null&&old.eventId!=""){Reply(response,new{added=0,eventId=old.eventId,duplicate=true});return;}}
   int added=0;if(item.isEvent&&Get(body,"capture")!="False"&&Get(body,"capture")!="false"){
    if(!SearchGate.Wait(0)){item.error="Поиск занят; событие можно добавить из новости позже.";}
    else try{
     string target=item.eventUrl!=""?item.eventUrl:item.url;Event e;string html="";
     bool useAnnouncement=target==item.url||item.articleChecked;
     try{html=new Uri(target).Host=="t.me"?"<p>"+System.Net.WebUtility.HtmlEncode(item.text)+"</p>":await Download(target);e=FromHtml(html,target,useAnnouncement?item.title:"",useAnnouncement?item.text:"");if(new Uri(target).Host!="t.me"&&Clean(html).Length<100&&!html.Contains("application/ld+json"))throw new Exception("Сайт вернул пустую оболочку.");}
     catch(Exception ex){e=FromHtml("<title>"+System.Net.WebUtility.HtmlEncode(item.title)+"</title><p>"+System.Net.WebUtility.HtmlEncode(item.text)+"</p>",target,item.title,item.text);item.error=Short(ex.Message,300);}
     if(target!=item.url&&!e.sources.Any(s=>s.url==item.url))e.sources.Add(new Source{title="Исходный анонс: "+source.name,url=item.url,kind="candidate"});
     ApplyDiscoveryEvidence(e,item);
     e.note="Автоматически найдено в «"+source.name+"». Дата публикации не считается датой мероприятия. Проверь допуск, сроки и расходы по источникам.";if(item.error!="")e.note+=" Страница условий недоступна: "+item.error;
     e.status="partial";e.discoveredFrom=item.url;e.discoveredAt=item.seenAt;
     if(Regex.IsMatch(Clean(html),@"Мероприятие завершено|регистрация завершена|регистрация закрыта",RegexOptions.IgnoreCase))e.registrationClosed=true;
     Normalize(e,null);
     lock(Gate){CheckDiscoveryRun(Get(body,"runId"));var existing=state.events.FirstOrDefault(x=>x.sources.Any(s=>DiscoveryKey(s.url)==DiscoveryKey(target)||DiscoveryKey(s.url)==DiscoveryKey(item.url)));if(existing!=null){item.eventId=existing.id;}else{added=Merge(new List<Event>{e});item.eventId=e.id;}
      var saved=state.links.FirstOrDefault(l=>DiscoveryKey(l.url)==DiscoveryKey(target));if(saved==null&&state.links.Count<2000)state.links.Add(new SavedLink{id=Guid.NewGuid().ToString("N"),url=target,title=e.name,added=item.seenAt,status="parsed",eventIds=new List<string>{item.eventId}});
     }
    }catch(Exception ex){item.error=Short(ex.Message,500);}finally{SearchGate.Release();}
   }
   lock(Gate){CheckDiscoveryRun(Get(body,"runId"));int index=state.news.items.FindIndex(x=>DiscoveryKey(x.url)==DiscoveryKey(item.url));if(index>=0)state.news.items[index]=item;else state.news.items.Insert(0,item);state.news.items=state.news.items.Take(300).ToList();Save();}Reply(response,new{added=added,eventId=item.eventId,error=item.error,duplicate=false});return;
  }
  if(action=="news-finish"){
   lock(Gate){CheckDiscoveryRun(Get(body,"runId"));var n=state.news;n.sourceResults=body.ContainsKey("results")?Parse<List<Dictionary<string,object>>>(Dump(body["results"])).Take(25).ToList():new List<Dictionary<string,object>>();Int32.TryParse(Get(body,"added"),out n.lastAdded);Int32.TryParse(Get(body,"found"),out n.lastFound);n.lastError=Short(Get(body,"error"),900);bool anyOk=n.sourceResults.Any(r=>Get(r,"ok")=="True"||Get(r,"ok")=="true");if(anyOk)n.lastCompleted=DateTime.UtcNow.ToString("o");n.nextCheckAt=DateTime.UtcNow.AddMinutes(anyOk?n.intervalHours*60:15).ToString("o");n.runId="";n.runningUntil="";Save();Reply(response,new{ok=true});}return;
  }
  throw new Exception("Команда новостей не найдена.");
 }
}
}
