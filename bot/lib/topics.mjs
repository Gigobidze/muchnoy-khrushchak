const rules = [
  ['biology', 'Биология и науки о жизни', /биологи|биоразнообраз|молекулярн\p{L}*\s+(?:биолог|генетик)|микробиолог|\b(?:biolog(?:y|ical|ists?)|life sciences?|biodiversity|microbiology|genetics)\b/iu],
  ['bioinformatics', 'Биоинформатика и геномика', /биоинформ|вычислительн\p{L}*\s+биолог|геномик|\b(?:bioinformatics|computational biology|genomics|transcriptomics)\b/iu],
  ['biotech', 'Биотехнологии', /биотех|биоинжен|\b(?:biotech(?:nology)?|bioengineering|biomanufacturing|biodesign|igem)\b/iu],
  ['medicine', 'Медицина и здоровье', /медицин|здравоохран|клиническ|кардиолог|онколог|\b(?:medicine|medical|health care|healthcare|public health|clinical|cardiology|oncology|primary care)\b/iu],
  ['ecology', 'Экология и климат', /эколог|климат|природоохран|устойчив\p{L}*\s+развити|\b(?:ecolog\w*|environment\w*|climate|conservation|sustainability)\b/iu],
  ['computing', 'ИТ, ИИ и данные', /программирован|информационн\p{L}*\s+технолог|искусственн\p{L}*\s+интеллект|машинн\p{L}*\s+обучен|кибербезопас|анализ\s+данных|(?:^|[^\p{L}])(?:ИТ|ИИ)(?!\p{L})|\b(?:computer science|data science|data analysis|machine learning|artificial intelligence|AI|software|cybersecurity)\b/iu],
  ['engineering', 'Инженерия и технологии', /инженер|приборостроени|робототех|материаловед|нанотехнолог|\b(?:engineering|robotics|materials science|nanotechnology|manufacturing)\b/iu],
  ['math-physics', 'Математика и физика', /математик|физик|астрофизик|космолог|астроном|\b(?:mathematics|physics|astronomy|astrophysics|cosmology|statistics)\b/iu],
  ['chemistry', 'Химия', /хими[яией]|химическ|катализ|\b(?:chemistry|chemical sciences?|catalysis)\b/iu],
  ['economics', 'Экономика и бизнес', /экономик|экономическ|финанс|предпринимател|\b(?:economics|economy|finance|entrepreneurship|management|business)\b/iu],
  ['politics-law', 'Право и политика', /правов|юридическ|юриспруден|политолог|права\s+человека|(?:международн|гражданск|уголовн)\p{L}*\s+прав[оауе]|международн\p{L}*\s+отношени|\b(?:law|legal|politics|political science|public policy|international relations|human rights|diplomacy)\b/iu],
  ['humanities', 'Гуманитарные и социальные науки', /гуманитар|социологи|психологи|истори(?:я|и|ческ)|философ|лингвист|литератур|\b(?:humanities|social sciences?|sociology|psychology|history|philosophy|linguistics|literature)\b/iu],
  ['education', 'Образование и академическая мобильность', /педагог|академическ\p{L}*\s+мобильност|стипенди|(?:^|[^\p{L}])обучени.{0,12}за рубеж|\b(?:pedagogy|scholarships?|study abroad|student exchange|education policy|open house)\b/iu],
];

export const topics = { ...Object.fromEntries(rules.map(([key, name]) => [key, name])), other: 'Другое' };

export function eventTopics(event) {
  const text = [event.title ?? event.name, event.text, event.summary].filter(Boolean).join(' ');
  const recognized = rules.filter(([, , pattern]) => pattern.test(text)).map(([key]) => key);
  const existing = (event.topics ?? []).filter(key => key !== 'other' && Object.hasOwn(topics, key));
  const found = [...new Set([...existing, ...recognized])];
  return found.length ? found : ['other'];
}
