import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import '../assets/news-parser.js';
const P=globalThis.KhrushchakNewsParser,now=Date.parse('2026-12-01T10:00:00Z');
const rss={id:'rss',name:'Science feed',url:'https://example.org/',feedUrl:'https://example.org/rss',reader:'rss'};
const r=P.parse(`<?xml version="1.0"?><rss><channel><item><title><![CDATA[Bio Hackathon 2027: applications open]]></title><link>https://example.org/hack?utm_source=feed&amp;id=1</link><description><![CDATA[<p>Register now. Teams of 3 students.</p>]]></description><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate></item><item><title>Winners announced: competition results</title><link>https://example.org/results</link><description>Results of the competition</description></item></channel></rss>`,rss,'competitions',now);
assert.equal(r.length,2);assert.equal(r[0].url,'https://example.org/hack?id=1');assert.equal(r[0].isEvent,true);assert.equal(r[1].isEvent,false);assert.equal(r[0].published,'2026-11-30T10:00:00.000Z');
const atom=P.parse(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Ecology Challenge 2027</title><link rel="self" href="https://example.org/entry.xml"/><link href="https://example.org/challenge" rel="alternate"/><published>2026-11-30T10:00:00Z</published><summary>Apply now</summary></entry></feed>`,rss,'competitions',now);assert.equal(atom[0].url,'https://example.org/challenge');
assert.throws(()=>P.parse('<!DOCTYPE rss [<!ENTITY x SYSTEM="file:///private">]><rss/>',rss),/сущности/);
const tg={id:'tg',name:'ITMO channel',url:'https://t.me/itmo_test',feedUrl:'https://t.me/s/itmo_test',reader:'telegram'};
const preview=`<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="itmo_test/15"><div class="tgme_widget_message_text js-message_text">Bio hackathon 2027! Register now at <a href="https://itmo.events/events/123?utm_source=tg">регистрация</a></div><time datetime="2026-11-30T10:00:00Z"></time></div></div><div class="tgme_widget_message_wrap"><div data-post="itmo_test/16"><div class="tgme_widget_message_text">Научные интервью. Мы рассказываем про конкурсы прошлых лет.</div></div></div>`;
const t=P.parse(preview,tg,'competitions',now);assert.equal(t.length,2);assert.equal(t[0].url,'https://t.me/itmo_test/15');assert.equal(t[0].eventUrl,'https://itmo.events/events/123');assert.equal(t[0].isEvent,true);assert.equal(t[1].isEvent,false);assert.equal(P.key('https://t.me/s/itmo_test/15?utm_source=x'),P.key(t[0].url));
assert.equal(P.isEvent({...t[0],published:'2025-01-01'},'competitions',now),false);assert.throws(()=>P.parse('<title>Just a moment</title>',rss),/браузере/);assert.throws(()=>P.parse('<title>Telegram</title>',tg),/недоступны/);
assert.equal(P.url('javascript:alert(1)',rss.url),'');assert.equal(P.url('https://user:pass@example.org/'),'');
assert.equal(P.parse('<a href="https://example.org/events/1">Bio Hackathon 2024</a>',{...rss,reader:'html'},'competitions',now).length,0);

const university={...rss,reader:'html',feedUrl:'https://example.org/press/'};
const listing=P.parse('<main><h2><a href="/posts/lab-update">Новости исследовательской лаборатории</a></h2></main>',university,'all',now);
assert.equal(listing.length,1);
assert.equal(listing[0].isEvent,false);
assert(P.canReadArticle(listing[0].url,university));
assert(!P.canReadArticle('https://another-example.org/posts/1',university));
const article='<article><h1>Новости исследовательской лаборатории</h1><p>Международная конференция «Клеточные модели» пройдёт 10–12 декабря 2026 года.</p><p>Регистрация открыта. Подать заявку можно до 7 декабря 2026 года.</p><a href="/events/cell-models?utm_source=news">Подать заявку</a></article>';
const event=P.article(article,listing[0],'all',now);
assert.equal(event.title,'Клеточные модели');
assert.equal(event.eventType,'conference');
assert.equal(event.start,'2026-12-10');
assert.equal(event.end,'2026-12-12');
assert.equal(event.deadline,'2026-12-07');
assert.equal(event.eventUrl,'https://example.org/events/cell-models');
assert.equal(event.isEvent,true);
assert.equal(P.article(article,listing[0],'competitions',now).isEvent,false);
const digest='<article><h1>Итоги работы центра</h1><p>Семинар состоялся 12 ноября 2026 года. Организаторы подвели итоги и опубликовали материалы.</p></article><aside>Семинар состоится 20 декабря 2026 года. Приглашаем студентов.</aside>';
assert.equal(P.article(digest,listing[0],'all',now).isEvent,false);
const cancelled=article.replace('Новости исследовательской лаборатории','Конференция отменена');
assert.equal(P.article(cancelled,listing[0],'all',now).isEvent,false);
const cancelledInBody=article.replace('пройдёт','отменена и не состоится');
assert.equal(P.article(cancelledInBody,listing[0],'all',now).isEvent,false);
const direct=P.article('<main><h1>Встреча молодых учёных</h1><p>02 Декабря 2026</p><p>Приглашаем исследователей, студентов и аспирантов обсудить работу научных лабораторий.</p></main>',{...listing[0],directEvent:true},'all',now);
assert.equal(direct.isEvent,true);
assert.equal(direct.start,'2026-12-02');
assert.equal(direct.published,'');
const schema='<script type="application/ld+json">{"@graph":[{"@type":["Thing","EducationEvent"],"name":"Open lecture","startDate":"2026-12-18T19:00:00+03:00"}]}</script>';
const structured=P.article(schema,listing[0],'all',now);
assert.equal(structured.isEvent,true);
assert.equal(structured.eventType,'seminar');
assert.equal(structured.start,'2026-12-18');
const registration=P.registrationInfo([
 'Регистрация с 10 декабря 2026 г. в 09:00 МСК до 15 декабря 2026 года в 23:59 по московскому времени.',
]);
assert.deepEqual(registration,{
 opens:{date:'2026-12-10',time:'09:00',zone:'МСК'},
 closes:{date:'2026-12-15',time:'23:59',zone:'МСК'},
});
assert.deepEqual(P.registrationInfo(['Applications open Monday, December 7, 2026 at 5:30 PM UTC+2.',
 'Registration closes 2026-12-11T21:15:00Z.']),{
 opens:{date:'2026-12-07',time:'17:30',zone:'UTC+2'},
 closes:{date:'2026-12-11',time:'21:15',zone:'Z'},
});
assert.deepEqual(P.registrationInfo(['Дедлайн подачи заявок — 23:59 12 декабря 2026 года.']),{
 closes:{date:'2026-12-12',time:'23:59'},
});
assert.deepEqual(P.registrationInfo(['Семинар пройдёт 12 декабря 2026 года в 18:00.']),{});
assert.deepEqual(P.registrationInfo(['Регистрация открыта. Хакатон пройдёт с 10 декабря 2026 по 12 декабря 2026 года.']),{});
console.log('PASS parser: feeds, full articles, event evidence, dates, archives, safe URLs and Telegram links');
