import {nominalRollMetrics} from './attendance-metrics';
export function MetricCards({metrics,className=''}) {
 return <div className={'metrics '+className}>{metrics.map(([label,value],i)=><section key={i}>{label}<strong>{value}</strong></section>)}</div>;
}
export function NominalRollMetrics({label,records}){
 return <MetricCards className="nominal-roll-metrics" metrics={nominalRollMetrics(label,records)}/>;
}
export function AttendanceMetricCards({rows}){
 if(!rows?.length)return null;
 return <div className="attendance-metric-scroll"><div className="metrics sitrep-metric-rows" style={{gridTemplateColumns:'repeat('+rows[0].length+', minmax(130px, 1fr))'}}>{rows.flat().map(([label,value],i)=><section key={i}>{label}<strong>{value}</strong></section>)}</div></div>;
}
