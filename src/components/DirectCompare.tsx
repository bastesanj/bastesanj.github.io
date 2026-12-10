import { useEffect, useState } from 'react';
import { finalPrice, kindLabel, operators, totalMb, type Package } from '../lib/catalog';
import { fa, gb, toman } from '../lib/format';

export default function DirectCompare({ packages }: { packages: Package[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const items = [first, second].map(id => packages.find(item => item.id === id));
  return <>
    <div className="form-grid">
      {([['بسته اول', first, setFirst], ['بسته دوم', second, setSecond]] as const).map(([label, value, change]) => (
        <label key={label}>{label}
          <select disabled={!ready} value={value} onChange={event => change(event.currentTarget.value)}>
            <option value="">انتخاب بسته</option>
            {packages.map(item => <option key={item.id} value={item.id}>{operators[item.operator].name} · {item.name} · {fa(item.durationDays ?? 0)} روز</option>)}
          </select>
        </label>
      ))}
    </div>
    {items.every(Boolean) && <div className="table-scroll" aria-live="polite"><table>
      <thead><tr><th scope="col">ویژگی</th>{items.map((item, index) => <th scope="col" key={index}>{item!.name}</th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">اپراتور</th>{items.map((item, i) => <td key={i}>{operators[item!.operator].name}</td>)}</tr>
        <tr><th scope="row">نوع بسته</th>{items.map((item, i) => <td key={i}>{kindLabel[item!.kind]}</td>)}</tr>
        <tr><th scope="row">حجم اسمی یا سقف</th>{items.map((item, i) => <td key={i}>{gb(totalMb(item!))}</td>)}</tr>
        <tr><th scope="row">اعتبار</th>{items.map((item, i) => <td key={i}>{fa(item!.durationDays!)} روز</td>)}</tr>
        <tr><th scope="row">قیمت نهایی</th>{items.map((item, i) => <td key={i}>{toman(finalPrice(item!)!)}</td>)}</tr>
        <tr><th scope="row">منبع</th>{items.map((item, i) => <td key={i}><a href={item!.sourceUrl}>اپراتور</a></td>)}</tr>
      </tbody>
    </table></div>}
  </>;
}
