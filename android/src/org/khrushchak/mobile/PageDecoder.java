package org.khrushchak.mobile;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.util.regex.*;
final class PageDecoder {
 static String decode(byte[] bytes,String content)throws Exception {
  if(bytes.length>=2&&(bytes[0]&255)==255&&(bytes[1]&255)==254)return new String(bytes,2,bytes.length-2,"UTF-16LE");
  if(bytes.length>=2&&(bytes[0]&255)==254&&(bytes[1]&255)==255)return new String(bytes,2,bytes.length-2,"UTF-16BE");
  try{return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString().replaceFirst("^\\uFEFF","");}catch(CharacterCodingException ex){}
  String head=new String(bytes,0,Math.min(bytes.length,12000),StandardCharsets.US_ASCII);
  Matcher meta=Pattern.compile("<meta\\b[^>]*charset\\s*=\\s*[\"']?\\s*([a-zA-Z0-9._-]+)",Pattern.CASE_INSENSITIVE).matcher(head);
  Matcher header=Pattern.compile("charset\\s*=\\s*[\"']?([a-zA-Z0-9._-]+)",Pattern.CASE_INSENSITIVE).matcher(content==null?"":content);
  for(String name:new String[]{meta.find()?meta.group(1):"",header.find()?header.group(1):"","windows-1251"})try{if(!name.isEmpty()&&!name.equalsIgnoreCase("utf-8"))return new String(bytes,Charset.forName(name));}catch(IllegalArgumentException ex){}
  throw new Exception("Кодировка страницы не распознана; ссылка сохранена.");
 }
 static String redirect(String html){
  Matcher m=Pattern.compile("<meta[^>]+http-equiv\\s*=\\s*[\"']refresh[\"'][^>]+content\\s*=\\s*[\"'][^\"']*url\\s*=\\s*([^\"'>]+)",Pattern.CASE_INSENSITIVE).matcher(html);
  return m.find()?m.group(1).trim().replace("&amp;","&"):null;
 }
}
