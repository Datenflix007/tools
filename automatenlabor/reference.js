/** All words in shortlex order, including ε. Stops at maxWords. */
export function* enumerateWords(alphabet, maxLength, maxWords=5000) {
  let count = 0;
  for (let length=0; length<=maxLength; length++) {
    if (length === 0) {
      if (++count>maxWords) return;
      yield '';
      continue;
    }
    if (alphabet.length === 0) return;
    const indices = Array(length).fill(0);
    while (true) {
      if (++count>maxWords) return;
      yield indices.map(i=>alphabet[i]).join('');
      let j=length-1;
      while (j>=0) {
        indices[j]++;
        if (indices[j]<alphabet.length) break;
        indices[j]=0;
        j--;
      }
      if (j<0) break;
    }
  }
}
export function wordCount(alphabetSize, maxLength) {
  let total = 0, current = 1;
  for(let i=0; i<=maxLength; i++) {total+=current;current*=alphabetSize;}
  return total;
}
export function createReference(id, regexSource='') {
  if (id === 'regex') {
    let pattern;
    try {pattern = new RegExp(`^(?:${regexSource})$`,'u');}
    catch(e) {throw new Error(`Ungültiger regulärer Ausdruck: ${e.message}`);}
    return word => pattern.test(word);
  }
  switch(id) {
    case 'ends-ab': return word=>word.endsWith('ab');
    case 'contains-b': return word=>word.includes('b');
    case 'even-a': return word=>[...word].filter(c=>c==='a').length%2===0;
    case 'anbn': return word=>/^a*b*$/.test(word) && (word.match(/a/g)||[]).length===(word.match(/b/g)||[]).length;
    case 'anbncn': return word=>/^a*b*c*$/.test(word) && (word.match(/a/g)||[]).length===(word.match(/b/g)||[]).length && (word.match(/b/g)||[]).length===(word.match(/c/g)||[]).length;
    case 'palindrome': return word=>{const chars=[...word];return chars.join('')===[...chars].reverse().join('');};
    case 'balanced-parens': return word=>{let d=0;for(const c of word){if(c==='(')d++;else if(c===')')d--;else return false;if(d<0)return false;}return d===0;};
    case 'all': return ()=>true;
    case 'none': return ()=>false;
    default: throw new Error(`Unbekannte Referenzsprache: ${id}`);
  }
}
