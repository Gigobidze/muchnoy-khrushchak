package org.khrushchak.mobile;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.URI;
import java.net.URL;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class MainActivity extends Activity {
 private static final String HOST="appassets.androidplatform.net";
 private static final String HOME="https://"+HOST+"/assets/index.html";
 private static final String KEY_ALIAS="khrushchak-openai-v1";
 private static final int EXPORT_FILE=101, PICK_FILE=102;
 private static final Set<String> ASSETS=new HashSet<String>(Arrays.asList("index.html","app.js","style.css","beetle.svg","mobile.css","mobile-core.js","mobile-shell.js","mobile-discovery.js","news-parser.js","news-ui.js","discovery-sources.json","seed.json","research.txt"));
 private final ExecutorService worker=Executors.newFixedThreadPool(5);
 private WebView web;
 private Store store;
 private ValueCallback<Uri[]> filePicker;
 private String exportId,exportText,sharedText;
 private boolean pageReady=false;private volatile boolean destroyed=false;

 @Override public void onCreate(Bundle bundle){
  super.onCreate(bundle);
  store=new Store(this);
  FrameLayout root=new FrameLayout(this);
  root.setBackgroundColor(Color.rgb(248,249,244));
  if(Build.VERSION.SDK_INT>=30){
   getWindow().setDecorFitsSystemWindows(false);
   root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener(){@Override public WindowInsets onApplyWindowInsets(View v,WindowInsets insets){android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars());v.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;}});
  }else root.setFitsSystemWindows(true);
  getWindow().setStatusBarColor(Color.rgb(248,249,244));
  getWindow().setNavigationBarColor(Color.rgb(248,249,244));
  getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  web=new WebView(this);web.setBackgroundColor(Color.rgb(248,249,244));
  root.addView(web,new FrameLayout.LayoutParams(-1,-1));setContentView(root);
  WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setAllowFileAccessFromFileURLs(false);settings.setAllowUniversalAccessFromFileURLs(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);settings.setSupportMultipleWindows(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);settings.setTextZoom(Math.round(getResources().getConfiguration().fontScale*100));
  web.addJavascriptInterface(new Bridge(),"MobileShell");
  web.setWebViewClient(new WebViewClient(){
   @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
    Uri uri=request.getUrl();String path=uri.getPath();
    if("https".equals(uri.getScheme())&&HOST.equals(uri.getHost())&&path!=null&&path.startsWith("/assets/")){
     String file=path.substring(8);
     if(ASSETS.contains(file))try{
      String mime=file.endsWith(".js")?"text/javascript":file.endsWith(".css")?"text/css":file.endsWith(".svg")?"image/svg+xml":file.endsWith(".json")?"application/json":file.endsWith(".txt")?"text/plain":"text/html";
      Map<String,String> headers=new HashMap<String,String>();headers.put("Cache-Control","no-store");headers.put("X-Content-Type-Options","nosniff");headers.put("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'");
      return new WebResourceResponse(mime,"UTF-8",200,"OK",headers,getAssets().open(file));
     }catch(Exception ignored){}
    }
    return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",new HashMap<String,String>(),new ByteArrayInputStream(new byte[0]));
   }
   @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){if(HOST.equals(request.getUrl().getHost())&&"https".equals(request.getUrl().getScheme()))return false;openExternal(request.getUrl().toString());return true;}
   @Override public void onPageFinished(WebView view,String url){if(url.equals(HOME)){pageReady=true;deliverSharedText();}}
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
    if(filePicker!=null)filePicker.onReceiveValue(null);filePicker=callback;
    Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType("*/*");intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/plain","text/calendar"});
    try{startActivityForResult(intent,PICK_FILE);}catch(Exception ex){filePicker.onReceiveValue(null);filePicker=null;Toast.makeText(MainActivity.this,"Не удалось открыть выбор файла",Toast.LENGTH_LONG).show();}return true;
   }
  });
  readShared(getIntent());web.loadUrl(HOME);
 }
 @Override public void onNewIntent(Intent intent){super.onNewIntent(intent);setIntent(intent);readShared(intent);deliverSharedText();}
 private void readShared(Intent intent){if(intent!=null&&Intent.ACTION_SEND.equals(intent.getAction())){String text=intent.getStringExtra(Intent.EXTRA_TEXT);if(text!=null)sharedText=text.length()>50000?text.substring(0,50000):text;}}
 private void deliverSharedText(){if(pageReady&&sharedText!=null){String text=sharedText;sharedText=null;web.evaluateJavascript("window.__receiveSharedText("+JSONObject.quote(text)+");",null);}}
 private void openExternal(final String url){try{URI uri=new URI(url);if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getRawUserInfo()!=null)return;runOnUiThread(new Runnable(){@Override public void run(){try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}catch(Exception ex){Toast.makeText(MainActivity.this,"Не найден браузер для ссылки",Toast.LENGTH_LONG).show();}}});}catch(Exception ignored){}}
 @Override public void onBackPressed(){web.evaluateJavascript("window.__handleAndroidBack ? window.__handleAndroidBack() : false",new ValueCallback<String>(){@Override public void onReceiveValue(String handled){if(!"true".equals(handled))MainActivity.this.finish();}});}
 @Override protected void onDestroy(){destroyed=true;worker.shutdownNow();if(web!=null){web.removeJavascriptInterface("MobileShell");web.destroy();}if(store!=null)store.close();super.onDestroy();}

 private void respond(final String id,final Object result,final String error){
  try{final JSONObject envelope=new JSONObject();envelope.put("ok",error==null);if(error==null)envelope.put("data",result==null?JSONObject.NULL:result);else envelope.put("error",error);
   runOnUiThread(new Runnable(){@Override public void run(){if(!destroyed&&!isFinishing()&&web!=null)web.evaluateJavascript("window.__nativeResult("+JSONObject.quote(id)+","+JSONObject.quote(envelope.toString())+");",null);}});
  }catch(Exception ignored){}
 }
 private final class Bridge {
  @JavascriptInterface public void request(final String id,final String action,final String payload){
   if(id==null||id.length()>100)return;
   if(payload==null||payload.length()>12000000){respond(id,null,"Слишком большой запрос. Уменьши размер импортируемой базы.");return;}
   worker.execute(new Runnable(){@Override public void run(){try{
    JSONObject body=new JSONObject(payload);Object result;
    if(action.equals("state.read")){String existing=store.read();if(existing==null){existing=readAsset("seed.json");store.write(existing);}result=new JSONObject(existing);}
    else if(action.equals("state.write")){JSONObject state=body.getJSONObject("state");if(!state.has("events")||!state.has("links"))throw new Exception("Не удалось сохранить базу: неполные данные");state.remove("keyConfigured");store.write(state.toString());result=new JSONObject().put("ok",true);}
    else if(action.equals("asset.read")){if(!"research.txt".equals(body.optString("name"))&&!"seed.json".equals(body.optString("name"))&&!"discovery-sources.json".equals(body.optString("name")))throw new Exception("Ресурс недоступен");result=readAsset(body.getString("name"));}
    else if(action.equals("secret.status"))result=readSecret().length()>0;
    else if(action.equals("secret.save")){saveSecret(body.optString("key",""));result=new JSONObject().put("ok",true);}
    else if(action.equals("network.get"))result=download(body.getString("url"),null,null);
    else if(action.equals("network.ai")){String key=readSecret();if(key.isEmpty())throw new Exception("Добавь API-ключ в настройках. Ссылки уже сохранены.");JSONObject response=download("https://api.openai.com/v1/responses",body.getJSONObject("payload").toString(),key);result=new JSONObject(response.getString("body"));}
    else if(action.equals("file.save")){beginExport(id,body);return;}
    else if(action.equals("app.open")){openExternal(body.getString("url"));result=new JSONObject().put("ok",true);}
    else throw new Exception("Действие не поддерживается");
    respond(id,result,null);
   }catch(Exception ex){String message=ex.getMessage();if(ex instanceof java.net.UnknownHostException)message="Сайт не найден. Проверь интернет и адрес ссылки.";else if(ex instanceof java.net.SocketTimeoutException)message="Сайт не ответил вовремя. Ссылка сохранена, можно повторить позже.";else if(ex instanceof javax.net.ssl.SSLException)message="Не удалось проверить защищённое соединение с сайтом.";respond(id,null,message==null?"Не удалось выполнить действие":message.substring(0,Math.min(message.length(),900)));}}});
  }
 }
 private String readAsset(String name)throws Exception{try(InputStream in=getAssets().open(name)){return new String(readLimited(in,12000000),StandardCharsets.UTF_8);}}
 private static byte[] readLimited(InputStream in,int max)throws Exception{ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[8192];int count;while((count=in.read(buffer))!=-1){out.write(buffer,0,count);if(out.size()>max)throw new Exception("Страница или файл слишком большой");}return out.toByteArray();}
 private static boolean publicIp(InetAddress address){byte[] b=address.getAddress();if(address.isAnyLocalAddress()||address.isLoopbackAddress()||address.isLinkLocalAddress()||address.isSiteLocalAddress()||address.isMulticastAddress())return false;if(b.length==16)return (b[0]&0xfe)!=0xfc;int first=b[0]&255,second=b[1]&255;return first!=0&&first!=127&&first<224&&!(first==100&&second>=64&&second<=127);}
 private static URL validate(String raw)throws Exception{
  URI uri=new URI(raw);if(!"https".equalsIgnoreCase(uri.getScheme())||uri.getRawUserInfo()!=null||uri.getHost()==null||!uri.getHost().contains(".")||(uri.getPort()!=-1&&uri.getPort()!=443))throw new Exception("Нужна публичная HTTPS-ссылка");
  String host=uri.getHost().toLowerCase(Locale.ROOT);if(host.endsWith(".local")||host.endsWith(".localhost"))throw new Exception("Локальные адреса не поддерживаются");
  InetAddress[] addresses=InetAddress.getAllByName(host);if(addresses.length==0)throw new Exception("Сайт не найден");for(InetAddress address:addresses)if(!publicIp(address))throw new Exception("Локальные и служебные адреса не поддерживаются");return uri.toURL();
 }
 private static JSONObject download(String raw,String post,String secret)throws Exception{
  for(int hop=0;hop<5;hop++){
   URL url=validate(raw);HttpURLConnection connection=(HttpURLConnection)url.openConnection();connection.setInstanceFollowRedirects(false);connection.setConnectTimeout(12000);connection.setReadTimeout(post==null?18000:240000);connection.setRequestProperty("User-Agent","Khrushchak-Android/1.1");connection.setRequestProperty("Accept","text/html,application/json,text/plain,*/*;q=0.5");
   try{
    if(post!=null){connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("Content-Type","application/json; charset=utf-8");connection.setRequestProperty("Authorization","Bearer "+secret);try(OutputStream out=connection.getOutputStream()){out.write(post.getBytes(StandardCharsets.UTF_8));}}
    int status=connection.getResponseCode();if(status>=300&&status<400){if(post!=null)throw new Exception("API перенаправил запрос; обработка остановлена");String location=connection.getHeaderField("Location");if(location==null)throw new Exception("У сайта некорректное перенаправление");raw=new URL(url,location).toString();continue;}
    if(status<200||status>=300){if(post!=null){if(status==401)throw new Exception("API-ключ не принят. Проверь настройки.");if(status==429)throw new Exception("Лимит или баланс API исчерпан.");if(status==403)throw new Exception("API недоступен для этого аккаунта или региона.");throw new Exception("API вернул ошибку "+status+". Проверь модель и доступ к Responses / web_search.");}throw new Exception("Сайт вернул HTTP "+status+". Ссылка сохранена для повтора.");}
    String content=connection.getContentType();if(content==null)content="text/html";if(content.toLowerCase(Locale.ROOT).contains("application/pdf"))throw new Exception("Это PDF. Обычный разбор поддерживает HTML; попробуй AI-разбор.");
    byte[] bytes;try(InputStream in=connection.getInputStream()){bytes=readLimited(in,post==null?3000000:8000000);}
    if(bytes.length>=4&&bytes[0]==37&&bytes[1]==80&&bytes[2]==68&&bytes[3]==70)throw new Exception("Это PDF; обычный разбор поддерживает HTML.");
    String decoded=PageDecoder.decode(bytes,content);if(post==null){String redirect=PageDecoder.redirect(decoded);if(redirect!=null){raw=new URL(url,redirect).toString();continue;}}
    return new JSONObject().put("body",decoded).put("contentType",content).put("url",raw);
   }finally{connection.disconnect();}
  }throw new Exception("Слишком много перенаправлений сайта");
 }
 private SecretKey encryptionKey()throws Exception{
  KeyStore keys=KeyStore.getInstance("AndroidKeyStore");keys.load(null);if(!keys.containsAlias(KEY_ALIAS)){KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());generator.generateKey();}return (SecretKey)keys.getKey(KEY_ALIAS,null);
 }
 private synchronized void saveSecret(String value)throws Exception{
  if(value.length()>2000)throw new Exception("API-ключ слишком длинный");if(value.trim().isEmpty()){getSharedPreferences("mhr_private",MODE_PRIVATE).edit().remove("api_key").apply();return;}
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,encryptionKey());JSONObject record=new JSONObject().put("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).put("data",Base64.encodeToString(cipher.doFinal(value.trim().getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP));getSharedPreferences("mhr_private",MODE_PRIVATE).edit().putString("api_key",record.toString()).apply();
 }
 private synchronized String readSecret(){try{String raw=getSharedPreferences("mhr_private",MODE_PRIVATE).getString("api_key",null);if(raw==null)return "";JSONObject record=new JSONObject(raw);Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.DECRYPT_MODE,encryptionKey(),new GCMParameterSpec(128,Base64.decode(record.getString("iv"),Base64.NO_WRAP)));return new String(cipher.doFinal(Base64.decode(record.getString("data"),Base64.NO_WRAP)),StandardCharsets.UTF_8);}catch(Exception ex){return "";}}
 private void beginExport(final String id,final JSONObject body){runOnUiThread(new Runnable(){@Override public void run(){try{if(exportId!=null)throw new Exception("Сначала заверши сохранение предыдущего файла");exportId=id;exportText=body.getString("text");String name=body.optString("name","Хрущак.json");Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT);intent.addCategory(Intent.CATEGORY_OPENABLE);intent.setType(body.optString("mime","application/json"));intent.putExtra(Intent.EXTRA_TITLE,name);startActivityForResult(intent,EXPORT_FILE);}catch(Exception ex){exportId=null;exportText=null;respond(id,null,ex.getMessage());}}});}
 @Override public void onActivityResult(int requestCode,int resultCode,Intent data){super.onActivityResult(requestCode,resultCode,data);
  if(requestCode==PICK_FILE&&filePicker!=null){filePicker.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode,data));filePicker=null;return;}
  if(requestCode==EXPORT_FILE){final String id=exportId,text=exportText;exportId=null;exportText=null;if(id==null)return;if(resultCode!=RESULT_OK||data==null||data.getData()==null){respond(id,null,"Сохранение отменено");return;}final Uri destination=data.getData();worker.execute(new Runnable(){@Override public void run(){try(OutputStream out=getContentResolver().openOutputStream(destination,"w")){if(out==null)throw new Exception("Файл недоступен");out.write(text.getBytes(StandardCharsets.UTF_8));respond(id,new JSONObject().put("ok",true),null);}catch(Exception ex){respond(id,null,"Не удалось сохранить файл: "+ex.getMessage());}}});}
 }
 private static final class Store extends SQLiteOpenHelper{
  Store(Context context){super(context,"khrushchak.db",null,1);}
  @Override public void onCreate(SQLiteDatabase db){db.execSQL("CREATE TABLE kv (name TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL)");}
  @Override public void onUpgrade(SQLiteDatabase db,int oldVersion,int newVersion){}
  synchronized String read(){try(Cursor rows=getReadableDatabase().query("kv",new String[]{"value"},"name=?",new String[]{"state"},null,null,null)){return rows.moveToFirst()?rows.getString(0):null;}}
  synchronized void write(String json){SQLiteDatabase db=getWritableDatabase();db.beginTransaction();try{ContentValues values=new ContentValues();values.put("name","state");values.put("value",json);if(db.insertWithOnConflict("kv",null,values,SQLiteDatabase.CONFLICT_REPLACE)==-1)throw new android.database.SQLException("Не удалось записать базу. Проверь свободное место.");db.setTransactionSuccessful();}finally{db.endTransaction();}}
 }
}
