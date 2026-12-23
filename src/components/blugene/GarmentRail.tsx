import type { CSSProperties } from 'react';
import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import SectionHeading from '@/components/blugene/SectionHeading';
import SourceNote from '@/components/blugene/SourceNote';
import {
  GARMENTS,
  GARMENT_MAKERS,
  GARMENT_RAIL_TOP_PERCENT,
  GARMENT_VIEWS,
  type GarmentPhoto,
} from '@/data/blugene/garments';

/**
 * 「Blugene 으로 만든 청바지」 — Japan Blue · Calik Denim 이 Blugene 으로 염색해 만든 청바지 여섯 벌(2026-12-22 고객 요청).
 * 사진은 배경이 빠진 투명 WebP 라 아이보리 바탕 위에 그대로 올린다. 색은 손대지 않고 그림자 같은 필터도 씌우지 않는다(`swatch-true-color`).
 *
 * 보여 주는 방식 두 가지
 *   views="front" (홈) — 여섯 벌의 앞면을 한 줄에. 회사별로 세 벌씩 묶고, 앞 · 뒤를 모두 보는 링크(cta)를 단다.
 *   views="both" (/dyeing-printing) — 회사마다 한 줄, 한 벌씩 앞 · 뒤를 짝지어 열두 장을 모두 보여 준다.
 *
 * 행거 레일
 * - 사진에 집게가 그대로 찍혀 있어, 집게를 지나는 가는 선 하나를 그어 옷이 레일에 걸린 모습으로 보이게 한다.
 * - 사진 높이가 모두 같으므로 칸의 폭을 사진의 가로세로비에 맞추면(fr) 옷이 같은 크기 · 같은 높이로 선다.
 *   그래서 폭을 똑같이 나누지 않는다 — 통이 넓은 Japan Blue 가 통이 좁은 Calik Denim 보다 작아 보이게 된다.
 * - md 이상에서는 한 줄(묶음 사이에 빈 칸), 그보다 좁으면 묶음마다 한 줄로 쌓는다. 쌓을 때도 옷 크기가 같도록
 *   묶음의 폭을 가로세로비 합에 비례시키고, 레일 선은 줄마다 끝까지 긋는다(오른쪽이 비어도 레일은 이어진다).
 */

type RailItem = { photo: GarmentPhoto; alt: string; caption: string };
type RailGroup = { key: string; label: string; origin?: string; items: RailItem[] };

/** 쌓인 줄(md 미만)에서 옷 한 벌이 가질 수 있는 가장 큰 높이 */
const STACK_MAX_HEIGHT_REM = 26;
/** md 이상에서 묶음 사이에 두는 빈 칸 */
const GROUP_GAP = '2.5%';

const ALT_KEY = { front: 'frontAlt', back: 'backAlt' } as const;

const aspect = (photo: GarmentPhoto) => photo.width / photo.height;
const groupAspect = (group: RailGroup) => group.items.reduce((sum, item) => sum + aspect(item.photo), 0);
const railAspect = (groups: RailGroup[]) => groups.reduce((sum, group) => sum + groupAspect(group), 0);
const tracks = (items: RailItem[]) =>
  items.map((item) => `minmax(0,${Math.round(aspect(item.photo) * 1000)}fr)`).join(' ');
const percent = (ratio: number) => `${(ratio * 100).toFixed(2)}%`;

function Rail({
  groups,
  widestRail,
  widestGroup,
  sizes,
}: {
  groups: RailGroup[];
  /** 같은 블록의 줄 가운데 가장 넓은 줄의 가로세로비 합 — 줄끼리 옷 크기를 맞추는 기준 */
  widestRail: number;
  /** 같은 블록의 묶음 가운데 가장 넓은 묶음의 가로세로비 합 — 쌓였을 때 기준 */
  widestGroup: number;
  sizes: string;
}) {
  // 묶음이 시작하는 칸 번호. 묶음 사이마다 빈 칸이 하나씩 끼어 있다.
  const firstColumn = groups.map(
    (_, index) => 1 + groups.slice(0, index).reduce((count, group) => count + group.items.length + 1, 0),
  );

  return (
    <div className="@container">
      <div
        className="flex max-w-[var(--stack-max)] flex-col gap-y-10 md:grid md:w-[var(--rail-share)] md:max-w-none md:gap-x-3 md:gap-y-0 md:[grid-template-columns:var(--rail-columns)] lg:gap-x-5"
        style={
          {
            '--rail-columns': groups.map((group) => tracks(group.items)).join(` ${GROUP_GAP} `),
            '--rail-share': percent(railAspect(groups) / widestRail),
            '--stack-max': `${(STACK_MAX_HEIGHT_REM * widestGroup).toFixed(2)}rem`,
          } as CSSProperties
        }
      >
        {groups.map((group, groupIndex) => (
          <div
            key={group.key}
            className="grid w-[var(--group-share)] gap-x-2 [grid-template-columns:var(--group-columns)] sm:gap-x-3 md:w-auto md:grid-cols-subgrid md:[grid-column:var(--group-column)] lg:gap-x-5"
            style={
              {
                '--group-columns': tracks(group.items),
                '--group-share': percent(groupAspect(group) / widestGroup),
                '--group-column': `${firstColumn[groupIndex]} / span ${group.items.length}`,
              } as CSSProperties
            }
          >
            {group.items.map((item, itemIndex) => (
              <figure key={item.photo.src} className="m-0">
                <div className="relative">
                  {/* 레일 선 — 묶음의 첫 사진에서 시작해 블록 폭(100cqw) 끝까지. 한 줄일 때(md 이상)는 첫 묶음만 긋는다.
                      사진 뒤에 깔리므로(z-0 < z-10) 집게가 선을 물고 있는 것처럼 보인다. */}
                  {itemIndex === 0 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-0 z-0 h-px w-[100cqw] bg-[color:var(--color-indigo-deep)]/35 ${
                        groupIndex > 0 ? 'md:hidden' : ''
                      }`}
                      style={{ top: `${GARMENT_RAIL_TOP_PERCENT}%` }}
                    />
                  )}
                  <Image
                    src={item.photo.src}
                    alt={item.alt}
                    width={item.photo.width}
                    height={item.photo.height}
                    sizes={sizes}
                    className="swatch-true-color relative z-10 block h-auto w-full"
                  />
                </div>
                <figcaption className="mt-3 text-center text-xs font-semibold tracking-[0.06em] break-keep text-[var(--color-slate-muted)] sm:mt-4">
                  {item.caption}
                </figcaption>
              </figure>
            ))}
            <p className="col-span-full mt-3 flex flex-wrap items-baseline gap-x-2 border-t border-[color:var(--color-washed)] pt-3 text-sm font-bold break-keep text-[var(--color-indigo-deep)] sm:text-base">
              {group.label}
              {group.origin && (
                <span className="text-[0.8125rem] font-medium text-[var(--color-slate-muted)]">{group.origin}</span>
              )}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

export default async function GarmentRail({
  views,
  cta = false,
}: {
  /** front — 앞면 여섯 장을 한 줄에(홈). both — 회사마다 한 줄, 앞 · 뒤 열두 장(/dyeing-printing) */
  views: 'front' | 'both';
  /** 앞 · 뒤를 모두 보여 주는 /dyeing-printing#garments 로 가는 링크를 둘지 (홈) */
  cta?: boolean;
}) {
  const t = await getTranslations('Garments');

  const makers = GARMENT_MAKERS.map((maker) => ({
    ...maker,
    garments: GARMENTS.filter((garment) => garment.maker === maker.id),
  }));

  // 한 줄 = 묶음 여럿. front 는 회사가 묶음(세 벌), both 는 한 벌이 묶음(앞 · 뒤)이고 회사마다 줄이 바뀐다.
  const rails: { key: string; heading?: { name: string; origin: string }; groups: RailGroup[] }[] =
    views === 'front'
      ? [
          {
            key: 'all',
            groups: makers.map((maker) => ({
              key: maker.id,
              label: maker.name,
              origin: t(maker.origin),
              items: maker.garments.map((garment) => ({
                photo: garment.front,
                alt: t('frontAlt', { name: `${maker.name} ${garment.no}` }),
                caption: garment.no,
              })),
            })),
          },
        ]
      : makers.map((maker) => ({
          key: maker.id,
          heading: { name: maker.name, origin: t(maker.origin) },
          groups: maker.garments.map((garment) => ({
            key: `${maker.id}-${garment.no}`,
            label: `${maker.name} ${garment.no}`,
            items: GARMENT_VIEWS.map((view) => ({
              photo: garment[view],
              alt: t(ALT_KEY[view], { name: `${maker.name} ${garment.no}` }),
              caption: t(view),
            })),
          })),
        }));

  const widestRail = Math.max(...rails.map((rail) => railAspect(rail.groups)));
  const widestGroup = Math.max(...rails.flatMap((rail) => rail.groups.map(groupAspect)));
  // 한 줄에 여섯 장이 서는 md 이상에서는 사진 한 장이 화면 폭의 약 1/6, 쌓였을 때는 묶음의 장수에 따라 1/3 또는 1/2 이다.
  const sizes =
    views === 'front'
      ? '(min-width: 1280px) 205px, (min-width: 768px) 16vw, 32vw'
      : '(min-width: 1280px) 205px, (min-width: 768px) 16vw, (min-width: 480px) 215px, 46vw';

  return (
    <div>
      <SectionHeading eyebrow={t('eyebrow')} title={t('title')} body={t('body')} size="hero" />

      <div className="mt-12 flex flex-col gap-14 sm:mt-16 lg:gap-16">
        {rails.map((rail) => (
          <div key={rail.key}>
            {rail.heading && (
              <h3 className="mb-6 flex flex-wrap items-baseline gap-x-3 text-xl font-bold tracking-[-0.01em] break-keep text-[var(--color-indigo-deep)] sm:mb-8 sm:text-2xl">
                {rail.heading.name}
                <span className="text-sm font-medium tracking-normal text-[var(--color-slate-muted)]">
                  {rail.heading.origin}
                </span>
              </h3>
            )}
            <Rail groups={rail.groups} widestRail={widestRail} widestGroup={widestGroup} sizes={sizes} />
          </div>
        ))}
      </div>

      <SourceNote className="mt-10 max-w-3xl">{t('note')}</SourceNote>

      {cta && (
        <Link
          href="/dyeing-printing#garments"
          className="mt-8 inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-denim)] underline underline-offset-4 hover:text-[var(--color-indigo-deep)]"
        >
          {t('link')}
          <span aria-hidden="true">→</span>
        </Link>
      )}
    </div>
  );
}
