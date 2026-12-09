import type { LocalPhotoSession } from '../services/localPhotoSession';
const labels={resize:'Redimensionamento',compression:'Compressão',conversion:'Conversão de formato',orientation:'Correção de orientação',metadata:'Remoção de metadados'};
export function imagePreparationReview(references:string[], session:LocalPhotoSession){
 return references.map((reference,index)=>{const facts=session.get(reference)?.diagnostic;return {
  label:index===0?'Imagem 1 — capa principal':`Imagem ${index+1} — adicional ${index}`,
  modified:!!facts?.processed,procedures:facts?.procedures?.map(key=>labels[key]) ?? [],
  before:facts?`${facts.originalResolution.width} × ${facts.originalResolution.height}, ${facts.originalSize} bytes`:'',
  after:facts?`${facts.preparedResolution.width} × ${facts.preparedResolution.height}, ${facts.preparedSize} bytes`:'',
 };});
}
