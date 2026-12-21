import type { Value } from './model';

export const normalizedOption=(value:Value)=>String(value??'').trim().replace(/\s+/g,' ').toLowerCase();

const severityLevels=['low','medium','moderate','high','critical','severe'];
const escapePattern=(text:string)=>text.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');

/** Suggestions only. The caller requires review before using a value. */
export function suggestDropdownOption(raw:Value,options:readonly string[],preferHigherSeverity=false) {
  if(typeof raw!=='string')return undefined;
  const text=normalizedOption(raw);
  const labels=options.map(option=>({option,label:normalizedOption(option)})).filter(item=>item.label);
  const exact=labels.find(item=>item.label===text);
  if(exact)return exact.option;

  const hits=labels.flatMap(({option,label})=>{
    const pattern=new RegExp('(?<![\\p{L}\\p{N}_])'+escapePattern(label)+'(?![\\p{L}\\p{N}_])','gu');
    return [...text.matchAll(pattern)].map(match=>({option,label,start:match.index,end:match.index+label.length}));
  }).sort((a,b)=>a.start-b.start||b.end-a.end);
  const matches:typeof hits=[];
  for(const hit of hits)if(hit.start>=(matches.at(-1)?.end??0))matches.push(hit);
  const first=matches[0];
  if(!first)return undefined;

  const prefixOnly=/^(?:[([{"'“‘]\s*)*$/u.test(text.slice(0,first.start));
  const range=[first];
  for(const hit of matches.slice(1)){
    const gap=text.slice(range.at(-1)!.end,hit.start);
    if(!/^\s*(?:\/|[-–—]?\s*to\b\s*[-–—]?|\bor\b|[–—-])\s*$/u.test(gap))break;
    range.push(hit);
  }
  if(/^\s*(?:\/|\bor\b|\bto\b|[-–—]\s*to\b)/u.test(text.slice(range.at(-1)!.end)))return undefined;
  const optionsFound=new Set(matches.map(hit=>hit.option));
  const negated=matches.some(hit=>/\b(?:no|not|never|neither|without|non)\b[\s-]*(?:[\p{L}]+[\s-]+){0,2}$/u.test(text.slice(0,hit.start)));
  if(negated&&!prefixOnly)return undefined;
  if(range.length>1&&(prefixOnly||range.length===matches.length)){
    if(!preferHigherSeverity||range.some(hit=>!severityLevels.includes(hit.label)))return undefined;
    return range.reduce((higher,hit)=>severityLevels.indexOf(hit.label)>severityLevels.indexOf(higher.label)?hit:higher).option;
  }
  if(prefixOnly&&/^\s*[:;,(–—-]/u.test(text.slice(first.end)))return first.option;
  return optionsFound.size===1?first.option:undefined;
}
