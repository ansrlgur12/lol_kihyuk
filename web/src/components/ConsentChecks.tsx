import { Link } from 'react-router-dom';

export interface Agreements {
  agreeTerms: boolean;
  agreePrivacy: boolean;
  agreeRecords: boolean;
}
export const allAgreed = (a: Agreements) => a.agreeTerms && a.agreePrivacy && a.agreeRecords;

/** 가입·재동의 화면의 동의 체크 (모두 필수) */
export default function ConsentChecks({ value, onChange }: { value: Agreements; onChange: (v: Agreements) => void }) {
  const set = (k: keyof Agreements) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.checked });
  const all = allAgreed(value);
  return (
    <div className="consent">
      <label className="check all">
        <input type="checkbox" checked={all} onChange={(e) => onChange({ agreeTerms: e.target.checked, agreePrivacy: e.target.checked, agreeRecords: e.target.checked })} />
        <span>모두 동의</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.agreeTerms} onChange={set('agreeTerms')} />
        <span>
          (필수) <Link to="/terms" target="_blank">이용약관</Link>에 동의해요
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.agreePrivacy} onChange={set('agreePrivacy')} />
        <span>
          (필수) <Link to="/privacy" target="_blank">개인정보처리방침</Link>에 동의해요
        </span>
      </label>
      <label className="check">
        <input type="checkbox" checked={value.agreeRecords} onChange={set('agreeRecords')} />
        <span>(필수) 내 라이엇 ID, 랭크·숙련도, 내전 경기 기록(챔피언·KDA·빌드)을 승인된 클랜원에게 보여 주는 데 동의해요</span>
      </label>
    </div>
  );
}
