import type { Entry, Values } from './model';

export type ImportMode = 'append' | 'merge' | 'replace';
export type DuplicateAction = 'skip' | 'update' | 'keep';
export interface ImportCandidate {
  row:Entry;
  explicit:Set<string>;
  line:number;
  file:string;
}

export function planSheetImport(existing:Entry[], candidates:ImportCandidate[], mode:ImportMode, duplicateAction:DuplicateAction,
  identity:(row:Entry)=>string, keyField:string, defaultPrefix:string, validate:(values:Values)=>void) {
  const matches=new Map<string,Entry[]>();
  const changes=new Map<string,Entry>();
  const added=new Set<string>();
  let duplicates=0, skipped=0;
  const index=(row:Entry,key:string)=>{
    if(key)matches.set(key,[...(matches.get(key)??[]),row]);
  };
  if(mode!=='replace')for(const row of existing)index(row,identity(row));
  for(const candidate of candidates){
    const row=candidate.row;
    const key=keyField&&!candidate.explicit.has(keyField)?'':identity(row);
    const same=key?matches.get(key)??[]:[];
    const at=candidate.file+' · row '+candidate.line;
    if(mode==='merge'&&!key)throw new Error(at+': enter the selected identifier in the file.');
    if(same.length){
      duplicates++;
      if(duplicateAction==='skip'){skipped++;continue;}
      if(duplicateAction==='update'){
        if(same.length!==1)throw new Error(at+': this identifier matches multiple records. Choose another identifier or duplicate action.');
        const match=same[0], prior=changes.get(match.id)??match;
        const values={...prior.values};
        for(const [field,value] of Object.entries(row.values)){
          if(candidate.explicit.has(field)){
            values[field]=value;
            delete values[defaultPrefix+field];
          }else if(field.startsWith(defaultPrefix)){
            const target=field.slice(defaultPrefix.length);
            if(values[target]===null||values[target]===undefined||values[target]===''){
              values[target]=row.values[target];
              values[field]=value;
            }
          }
        }
        try{validate(values);}catch(error){throw new Error(at+': '+(error instanceof Error?error.message:String(error)));}
        changes.set(match.id,{...prior,values});
        continue;
      }
    }
    const values={...row.values};
    try{validate(values);}catch(error){throw new Error(at+': '+(error instanceof Error?error.message:String(error)));}
    const next={...row,values};
    index(next,key);
    changes.set(next.id,next);
    added.add(next.id);
  }
  return {rows:[...changes.values()],added:added.size,updated:changes.size-added.size,duplicates,skipped};
}
