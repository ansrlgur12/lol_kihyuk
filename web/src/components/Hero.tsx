import type { CSSProperties, ReactNode } from 'react';

/**
 * 화면 위쪽 배너. 챔피언 스플래시 아트(Data Dragon)를 배경으로 깐다.
 * 라이엇 Legal Jibber Jabber 정책: 무료·비상업 팬 사이트는 게임 아트를 쓸 수 있고, 비보증 문구는 화면 아래에 있다.
 */
const DDRAGON = 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash';

// 챔피언마다 얼굴이 보이도록 배경 위치를 조금씩 맞춘다
const FOCUS: Record<string, string> = {
  Ahri: '70% 18%',
  Jinx: '65% 25%',
  Yasuo: '62% 20%',
  LeeSin: '60% 18%',
  Thresh: '62% 20%',
  Kaisa: '62% 15%',
  Akali: '60% 20%',
  Ezreal: '62% 18%',
  Lux: '65% 15%',
  Darius: '62% 22%',
  Garen: '60% 22%',
  Sett: '60% 20%',
  Viego: '62% 20%',
  Jayce: '60% 20%',
};

export const HOME_CHAMPS = ['Ahri', 'Jinx', 'Yasuo', 'LeeSin', 'Thresh', 'Kaisa', 'Akali', 'Ezreal', 'Lux', 'Darius', 'Sett', 'Viego'];

/** 날짜마다 바뀌는 챔피언 (하루 동안은 같은 그림) */
export function champOfDay(list = HOME_CHAMPS) {
  const d = new Date();
  return list[(d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) % list.length];
}

export function splashUrl(champ: string, skin = 0) {
  return `${DDRAGON}/${champ}_${skin}.jpg`;
}

export default function Hero({
  champ,
  kicker,
  title,
  sub,
  children,
  icon,
}: {
  champ: string;
  kicker?: ReactNode;
  title: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
  icon?: ReactNode;
}) {
  const style = { backgroundImage: `url(${splashUrl(champ)})`, backgroundPosition: FOCUS[champ] || '60% 20%' } as CSSProperties;
  return (
    <header className="hero">
      <div className="hero-bg" style={style} aria-hidden="true" />
      <div className="hero-body">
        {icon}
        <div className="hero-text">
          {kicker && <div className="hero-kicker">{kicker}</div>}
          <h1 className="hero-title">{title}</h1>
          {sub && <div className="hero-sub">{sub}</div>}
        </div>
      </div>
      {children && <div className="hero-actions">{children}</div>}
    </header>
  );
}

/** 로그인·가입 화면 위쪽에 까는 챔피언 아트 */
export function AuthBackdrop({ champ }: { champ: string }) {
  const style = { backgroundImage: `url(${splashUrl(champ)})`, backgroundPosition: FOCUS[champ] || '60% 20%' } as CSSProperties;
  return (
    <div className="auth-backdrop" aria-hidden="true">
      <div className="hero-bg" style={style} />
    </div>
  );
}
