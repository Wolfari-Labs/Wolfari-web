import type { CSSProperties, ReactNode } from 'react';
import happy from '../assets/wolfi/wolfi-happy.webp';
import map from '../assets/wolfi/wolfi-map.webp';
import mark from '../assets/wolfi/wolfi-mark.webp';
import sad from '../assets/wolfi/wolfi-sad.webp';
import sleep from '../assets/wolfi/wolfi-sleep.webp';
import surprised from '../assets/wolfi/wolfi-surprised.webp';
import wave from '../assets/wolfi/wolfi-wave.webp';
import wink from '../assets/wolfi/wolfi-wink.webp';
import { Spark } from './BrandMarks';
import styles from './WolfiScene.module.css';

const art = { happy, map, mark, sad, sleep, surprised, wave, wink };
const cx = (...names: string[]) => names.map((name) => styles[name]).join(' ');

/** Wolfi poses from the identity board ("Bộ dáng Wolfi"). */
export const wolfiPoses = { wave, map, mark, happy, wink, surprised, sad, sleep } as const;
export type WolfiPoseName = keyof typeof wolfiPoses;

export function WolfiPose({
  pose,
  className,
  alt = '',
}: {
  pose: WolfiPoseName;
  className?: string | undefined;
  alt?: string;
}) {
  return (
    <img
      className={className}
      src={wolfiPoses[pose]}
      alt={alt}
      aria-hidden={alt ? undefined : true}
    />
  );
}

/** The 12 situations of the board "Wolfi theo tình huống". Looping motion is only used while
 * waiting (syncing, group-waiting, no-notifications); everything else plays once. */
export type WolfiSceneKind =
  | 'saved'
  | 'save-failed'
  | 'syncing'
  | 'morning'
  | 'reminder'
  | 'not-found'
  | 'no-photos'
  | 'invite-sent'
  | 'group-ready'
  | 'group-waiting'
  | 'no-notifications'
  | 'trip-complete';

const MEMBER_SEATS: CSSProperties[] = [
  { left: '24px', top: '34px', background: '#DCE9FF', animationDelay: '400ms' },
  { left: '22px', top: '118px', background: '#FFE0D4', animationDelay: '600ms' },
  { left: '212px', top: '30px', background: '#FFF0C2', animationDelay: '800ms' },
  { left: '232px', top: '104px', background: '#E9E1FF', animationDelay: '1000ms' },
];

const backgrounds: Record<WolfiSceneKind, string> = {
  saved: '#E9FBF3',
  'save-failed': '#FDECE7',
  syncing: '#E5F3FA',
  morning: 'linear-gradient(180deg,#FFF0C2,#FFE0D4)',
  reminder: '#E9E1FF',
  'not-found': '#E5F3FA',
  'no-photos': '#FFE0D4',
  'invite-sent': '#DCE9FF',
  'group-ready': '#E9FBF3',
  'group-waiting': '#FFF0C2',
  'no-notifications': 'linear-gradient(180deg,#2B3550,#4A5A8C)',
  'trip-complete': 'linear-gradient(160deg,#E9FBF3,#E5F3FA)',
};

/**
 * Illustration only (decorative): the page states the situation in text next to it.
 * `label` fills the chip of the morning and reminder scenes (real trip data only; no chip
 * without it). `initials` seats up to four members around Wolfi in the group-ready scene.
 */
export function WolfiScene({
  kind,
  label,
  initials = [],
  size = 'md',
  className,
}: {
  kind: WolfiSceneKind;
  label?: string | undefined;
  initials?: string[];
  size?: 'sm' | 'md';
  className?: string | undefined;
}) {
  const scenes: Record<WolfiSceneKind, () => ReactNode> = {
    saved: () => (
      <>
        <span
          className={cx('bust', 'hop')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.happy}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
        <span
          className={cx('bub', 'pop')}
          style={{ right: '30px', top: '26px', animationDelay: '600ms' }}
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#1F2A44"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path
              d="M5.5 3.5h9.4l3.6 3.6v11.4a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"
              fill="#DCE9FF"
              stroke="none"
            />
            <path d="M5.5 3.5h9.4l3.6 3.6v11.4a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" />
            <path d="M7.5 3.5v4h6v-4" />
            <path d="M7 20.5V15h7v5.5" />
            <circle cx="18" cy="18" r="4.9" fill="#D6F5E8" stroke="#1F2A44" strokeWidth="1.3" />
            <path d="m15.9 18.1 1.5 1.5 2.8-3" fill="none" stroke="#23784F" strokeWidth="1.7" />
          </svg>
        </span>
        <Spark
          className={cx('pop')}
          style={{
            left: '46px',
            top: '40px',
            width: '16px',
            height: '16px',
            animationDelay: '800ms',
          }}
        />
        <Spark
          className={cx('pop')}
          style={{
            left: '70px',
            top: '92px',
            width: '10px',
            height: '10px',
            animationDelay: '900ms',
          }}
        />
        <Spark
          className={cx('pop')}
          style={{
            left: '220px',
            top: '110px',
            width: '12px',
            height: '12px',
            animationDelay: '1000ms',
          }}
        />
      </>
    ),
    'save-failed': () => (
      <>
        <span
          className={cx('bust', 'hop', 'sway')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.sad}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
        <span
          className={cx('bub', 'pop', 'shk')}
          style={{ right: '28px', top: '28px', animationDelay: '500ms' }}
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#1F2A44"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path
              d="M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5-.6A4.3 4.3 0 0 0 7 18.5Z"
              fill="#DCE9FF"
              stroke="none"
            />
            <path d="M7 18.5h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.5-.6A4.3 4.3 0 0 0 7 18.5Z" />
            <path d="M11 16.5V11m-2.3 2.2L11 10.9l2.3 2.3" />
            <circle cx="18" cy="18" r="4.9" fill="#FDECE7" stroke="#1F2A44" strokeWidth="1.3" />
            <path
              d="M16.4 16.4l3.2 3.2M19.6 16.4l-3.2 3.2"
              fill="none"
              stroke="#C2361F"
              strokeWidth="1.7"
            />
          </svg>
        </span>
      </>
    ),
    syncing: () => (
      <>
        <span
          className={cx('spin')}
          style={{
            left: '50%',
            top: '18px',
            width: '200px',
            height: '200px',
            marginLeft: '-100px',
            display: 'block',
          }}
        >
          <svg
            width="200"
            height="200"
            viewBox="0 0 200 200"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle
              cx="100"
              cy="100"
              r="84"
              stroke="#5B8CFF"
              strokeWidth="5"
              strokeDasharray="70 40"
            />
            <path d="M178 70l6 20-20-4" stroke="#5B8CFF" strokeWidth="5" />
            <path d="M22 130l-6-20 20 4" stroke="#3CC9B0" strokeWidth="5" />
          </svg>
        </span>
        <span
          className={cx('bust', 'hop', 'breathe')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.mark}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
      </>
    ),
    morning: () => (
      <>
        <span className={cx('rise')} style={{ left: '26px', top: '34px', display: 'block' }}>
          <svg
            width="120"
            height="120"
            viewBox="0 0 120 120"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="60" cy="60" r="38" fill="#FFD9A0" />
            <circle cx="60" cy="60" r="54" fill="#FFD9A0" opacity=".35" />
          </svg>
        </span>
        <span style={{ left: '0', bottom: '0', display: 'block' }}>
          <svg
            width="300"
            height="90"
            viewBox="0 0 300 90"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M0 60Q60 20 130 50T300 40V90H0Z" fill="#D6F5E8" />
            <path d="M0 75Q90 50 170 70T300 66V90H0Z" fill="#BDEEDF" />
          </svg>
        </span>
        <img
          className={cx('hop')}
          src={art.wave}
          alt=""
          style={{ left: '50%', bottom: '-10px', height: '176px', marginLeft: '-48px' }}
        />
        {label && (
          <span
            className={cx('chip', 'pop')}
            style={{ right: '18px', top: '22px', animationDelay: '800ms' }}
          >
            {label}
          </span>
        )}
      </>
    ),
    reminder: () => (
      <>
        <span
          className={cx('bust', 'hop')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.surprised}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
        <span
          style={{
            right: '34px',
            top: '30px',
            width: '70px',
            height: '70px',
            borderRadius: '35px',
            background: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 8px 20px -8px rgba(31,42,68,.35)',
          }}
        >
          <span className={cx('ring')} style={{ display: 'block' }}>
            <svg
              width="44"
              height="44"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#1F2A44"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path
                d="M5.8 16.6V11a6.2 6.2 0 0 1 12.4 0v5.6l1.5 1.7H4.3Z"
                fill="#DCE9FF"
                stroke="none"
              />
              <path d="M5.8 16.6V11a6.2 6.2 0 0 1 12.4 0v5.6l1.5 1.7H4.3Z" />
              <path d="M10 20.8a2.4 2.4 0 0 0 4 0" />
              <path
                d="M19.60 1.80Q20.02 3.98 22.20 4.40Q20.02 4.82 19.60 7.00Q19.18 4.82 17.00 4.40Q19.18 3.98 19.60 1.80Z"
                fill="#F6C445"
                stroke="#1F2A44"
                strokeWidth="1.0"
              />
            </svg>
          </span>
        </span>
        <span
          className={cx('wave2')}
          style={{
            right: '34px',
            top: '30px',
            width: '70px',
            height: '70px',
            borderRadius: '35px',
            border: '3px solid #6B4EE6',
            boxSizing: 'border-box',
          }}
        ></span>
        {label && (
          <span
            className={cx('chip', 'pop')}
            style={{ left: '22px', top: '26px', animationDelay: '700ms' }}
          >
            {label}
          </span>
        )}
      </>
    ),
    'not-found': () => (
      <>
        <img
          className={cx('hop')}
          src={art.map}
          alt=""
          style={{ left: '50%', bottom: '6px', height: '150px', marginLeft: '-106px' }}
        />
        <span className={cx('sweep')} style={{ left: '212px', top: '132px', display: 'block' }}>
          <svg
            width="48"
            height="48"
            viewBox="0 0 48 48"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle
              cx="19"
              cy="19"
              r="13"
              fill="#FFFFFF"
              fillOpacity=".55"
              stroke="#1F2A44"
              strokeWidth="4"
            />
            <path d="m29 29 13 13" stroke="#1F2A44" strokeWidth="6" />
          </svg>
        </span>
        <span
          className={cx('bub', 'pop')}
          style={{
            right: '26px',
            top: '22px',
            width: '46px',
            height: '46px',
            fontSize: '24px',
            fontWeight: '900',
            color: '#245CB8',
            animationDelay: '700ms',
          }}
        >
          ?
        </span>
      </>
    ),
    'no-photos': () => (
      <>
        <span
          className={cx('drop')}
          style={
            {
              left: '26px',
              top: '40px',
              '--r': '-12deg',
              animationDelay: '300ms',
              width: '54px',
              height: '62px',
              background: '#FFFFFF',
              borderRadius: '6px',
              boxShadow: '0 6px 14px -6px rgba(31,42,68,.4)',
              display: 'block',
            } as CSSProperties
          }
        >
          <span
            style={{
              position: 'absolute',
              left: '5px',
              top: '5px',
              right: '5px',
              height: '40px',
              borderRadius: '3px',
              background: '#DCE9FF',
            }}
          ></span>
        </span>
        <span
          className={cx('drop')}
          style={
            {
              left: '214px',
              top: '30px',
              '--r': '10deg',
              animationDelay: '450ms',
              width: '54px',
              height: '62px',
              background: '#FFFFFF',
              borderRadius: '6px',
              boxShadow: '0 6px 14px -6px rgba(31,42,68,.4)',
              display: 'block',
            } as CSSProperties
          }
        >
          <span
            style={{
              position: 'absolute',
              left: '5px',
              top: '5px',
              right: '5px',
              height: '40px',
              borderRadius: '3px',
              background: '#D6F5E8',
            }}
          ></span>
        </span>
        <span
          className={cx('drop')}
          style={
            {
              left: '232px',
              top: '110px',
              '--r': '-6deg',
              animationDelay: '600ms',
              width: '54px',
              height: '62px',
              background: '#FFFFFF',
              borderRadius: '6px',
              boxShadow: '0 6px 14px -6px rgba(31,42,68,.4)',
              display: 'block',
            } as CSSProperties
          }
        >
          <span
            style={{
              position: 'absolute',
              left: '5px',
              top: '5px',
              right: '5px',
              height: '40px',
              borderRadius: '3px',
              background: '#FFF0C2',
            }}
          ></span>
        </span>
        <span
          className={cx('bust', 'hop')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.wink}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
      </>
    ),
    'invite-sent': () => (
      <>
        <svg
          width="300"
          height="210"
          viewBox="0 0 300 210"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ left: '0', top: '0' }}
        >
          <path
            d="M150 150 C 190 110, 210 60, 280 24"
            stroke="#5B8CFF"
            strokeWidth="3"
            strokeDasharray="4 8"
          />
        </svg>
        <img
          className={cx('hop')}
          src={art.wave}
          alt=""
          style={{ left: '30px', bottom: '-10px', height: '176px' }}
        />
        <span
          className={cx('fly')}
          style={{
            left: '0',
            top: '0',
            offsetPath: "path('M150 150 C 190 110, 210 60, 280 24')",
            animationDelay: '300ms',
            animationIterationCount: '3',
            display: 'block',
            width: '26px',
            height: '26px',
          }}
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 26 26"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12 23 3l-6 20-4-8Z" fill="#FFFFFF" stroke="#1F2A44" strokeWidth="2" />
            <path d="m13 15 10-12" stroke="#1F2A44" strokeWidth="2" />
          </svg>
        </span>
        <span
          className={cx('fly')}
          style={{
            left: '0',
            top: '0',
            offsetPath: "path('M150 150 C 190 110, 210 60, 280 24')",
            animationDelay: '1000ms',
            animationIterationCount: '3',
            display: 'block',
            width: '26px',
            height: '26px',
          }}
        >
          <svg
            width="26"
            height="26"
            viewBox="0 0 26 26"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12 23 3l-6 20-4-8Z" fill="#FFFFFF" stroke="#1F2A44" strokeWidth="2" />
            <path d="m13 15 10-12" stroke="#1F2A44" strokeWidth="2" />
          </svg>
        </span>
      </>
    ),
    'group-ready': () => (
      <>
        {initials.slice(0, 4).map((initial, index) => (
          <span key={index} className={cx('pop', 'member')} style={MEMBER_SEATS[index]}>
            {initial}
            <span className={cx('memberCheck')}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#23784F"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
          </span>
        ))}
        <span
          className={cx('bust', 'hop')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.happy}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
        <Spark
          className={cx('pop')}
          style={{
            left: '140px',
            top: '16px',
            width: '18px',
            height: '18px',
            animationDelay: '1300ms',
          }}
        />
      </>
    ),
    'group-waiting': () => (
      <>
        <span
          className={cx('bust', 'hop', 'breathe')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.mark}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
        <span
          style={{ right: '30px', top: '28px', display: 'block', width: '60px', height: '60px' }}
        >
          <svg
            width="60"
            height="60"
            viewBox="0 0 60 60"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="30" cy="30" r="24" fill="#FFFFFF" stroke="#1F2A44" strokeWidth="4" />
            <circle cx="30" cy="30" r="3" fill="#1F2A44" />
          </svg>
          <span
            className={cx('spin')}
            style={{
              position: 'absolute',
              left: '28px',
              top: '12px',
              width: '4px',
              height: '18px',
              borderRadius: '2px',
              background: '#B7791F',
              transformOrigin: '2px 18px',
            }}
          ></span>
        </span>
        <span
          className={cx('dots', 'pop')}
          style={{
            left: '24px',
            top: '34px',
            height: '38px',
            padding: '0 12px',
            borderRadius: '19px',
            background: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            boxShadow: '0 6px 16px -6px rgba(31,42,68,.3)',
            animationDelay: '500ms',
          }}
        >
          <span></span>
          <span></span>
          <span></span>
        </span>
      </>
    ),
    'no-notifications': () => (
      <>
        <span style={{ left: '28px', top: '24px', display: 'block' }}>
          <svg
            width="56"
            height="56"
            viewBox="0 0 56 56"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M40 8a22 22 0 1 0 8 30A17 17 0 0 1 40 8Z" fill="#FFF0C2" />
          </svg>
        </span>
        <span
          className={cx('twk')}
          style={{
            left: '110px',
            top: '30px',
            width: '10px',
            height: '10px',
            display: 'block',
            animationDelay: '0ms',
          }}
        >
          <Spark style={{ width: '100%', height: '100%' }} />
        </span>
        <span
          className={cx('twk')}
          style={{
            left: '250px',
            top: '50px',
            width: '12px',
            height: '12px',
            display: 'block',
            animationDelay: '600ms',
          }}
        >
          <Spark style={{ width: '100%', height: '100%' }} />
        </span>
        <span
          className={cx('twk')}
          style={{
            left: '220px',
            top: '20px',
            width: '8px',
            height: '8px',
            display: 'block',
            animationDelay: '1200ms',
          }}
        >
          <Spark style={{ width: '100%', height: '100%' }} />
        </span>
        <span
          className={cx('twk')}
          style={{
            left: '60px',
            top: '110px',
            width: '8px',
            height: '8px',
            display: 'block',
            animationDelay: '900ms',
          }}
        >
          <Spark style={{ width: '100%', height: '100%' }} />
        </span>
        <span
          className={cx('bust', 'breathe')}
          style={{ display: 'block', width: '124px', height: '168px' }}
        >
          <img
            src={art.sleep}
            alt=""
            style={{ width: '124px', height: '168px', objectFit: 'contain' }}
          />
        </span>
        <span
          className={cx('zz')}
          style={{
            left: '178px',
            top: '70px',
            fontSize: '18px',
            fontWeight: '900',
            color: '#DCE9FF',
            animationDelay: '0ms',
          }}
        >
          Z
        </span>
        <span
          className={cx('zz')}
          style={{
            left: '178px',
            top: '70px',
            fontSize: '14px',
            fontWeight: '900',
            color: '#DCE9FF',
            animationDelay: '900ms',
          }}
        >
          Z
        </span>
        <span
          className={cx('zz')}
          style={{
            left: '178px',
            top: '70px',
            fontSize: '22px',
            fontWeight: '900',
            color: '#DCE9FF',
            animationDelay: '1800ms',
          }}
        >
          Z
        </span>
      </>
    ),
    'trip-complete': () => (
      <>
        <svg
          width="300"
          height="210"
          viewBox="0 0 300 210"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          style={{ left: '0', top: '0' }}
        >
          <path
            className={cx('draw')}
            d="M28 168 C 70 120, 120 190, 170 140 S 250 80, 262 52"
            stroke="#12868B"
            strokeWidth="4"
          />
        </svg>
        <span
          className={cx('pop')}
          style={{ left: '248px', top: '22px', animationDelay: '1800ms', display: 'block' }}
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#1F2A44"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path
              d="M12 21.2s-6.8-6.1-6.8-11.4a6.8 6.8 0 0 1 13.6 0c0 5.3-6.8 11.4-6.8 11.4Z"
              fill="#DCE9FF"
              stroke="none"
            />
            <path d="M12 21.2s-6.8-6.1-6.8-11.4a6.8 6.8 0 0 1 13.6 0c0 5.3-6.8 11.4-6.8 11.4Z" />
            <path
              d="M12.00 6.20Q12.58 9.22 15.60 9.80Q12.58 10.38 12.00 13.40Q11.42 10.38 8.40 9.80Q11.42 9.22 12.00 6.20Z"
              fill="#F6C445"
              stroke="#1F2A44"
              strokeWidth="1.0"
            />
          </svg>
        </span>
        <img
          className={cx('hop')}
          src={art.map}
          alt=""
          style={{ left: '40px', bottom: '4px', height: '128px' }}
        />
        <Spark
          className={cx('pop')}
          style={{
            left: '200px',
            top: '26px',
            width: '14px',
            height: '14px',
            animationDelay: '2000ms',
          }}
        />
        <Spark
          className={cx('pop')}
          style={{
            left: '150px',
            top: '60px',
            width: '10px',
            height: '10px',
            animationDelay: '2150ms',
          }}
        />
      </>
    ),
  };
  return (
    <div
      className={[styles.frame, styles[size], className].filter(Boolean).join(' ')}
      aria-hidden="true"
      data-wolfi-scene={kind}
    >
      <div className={styles.sc} style={{ background: backgrounds[kind] }}>
        {scenes[kind]()}
      </div>
    </div>
  );
}
