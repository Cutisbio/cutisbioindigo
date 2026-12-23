/**
 * Blugene 으로 염색해 만든 청바지 — 고객 제공(2026-12-22 채팅 첨부 Denim_Photos.pdf) 사진 12장.
 * Japan Blue(일본) 세 벌과 Calik Denim(튀르키예) 세 벌의 앞 · 뒤다. 회사 표기 · 번호(01~03)는 PDF 의 표기를 따랐고,
 * 번호가 작을수록 색이 짙다. 사진에 없는 사실(원단 중량 · 워싱 이름 등)은 적지 않는다.
 *
 * 파일은 scripts/build-garment-photos.py 가 PDF 에서 만든다: 배경만 빠진(투명) WebP, 높이는 모두 1100px 이고
 * 폭만 다르다. 색은 손대지 않았다. 출처는 public/blugene/asset-manifest.json 에 있다.
 * 화면 글자(제목 · 앞뒤 · 나라 이름 · 대체 문구)는 messages 의 Garments.* 가 맡는다.
 */
export type GarmentPhoto = { readonly src: string; readonly width: number; readonly height: number };
export type GarmentView = 'front' | 'back';
export type GarmentMakerId = 'japanBlue' | 'calikDenim';

export const GARMENT_VIEWS = ['front', 'back'] as const satisfies readonly GarmentView[];

/** 만든 회사 — 화면에 놓는 순서(왼쪽 → 오른쪽, 위 → 아래). 이름은 고유명사라 번역하지 않는다. */
export const GARMENT_MAKERS = [
  { id: 'japanBlue', name: 'Japan Blue', origin: 'originJapan' },
  { id: 'calikDenim', name: 'Calik Denim', origin: 'originTurkiye' },
] as const satisfies readonly { id: GarmentMakerId; name: string; origin: string }[];

export const GARMENTS = [
  {
    maker: 'japanBlue',
    no: '01',
    front: { src: '/blugene/garments/japan-blue-01-front.webp', width: 570, height: 1100 },
    back: { src: '/blugene/garments/japan-blue-01-back.webp', width: 547, height: 1100 },
  },
  {
    maker: 'japanBlue',
    no: '02',
    front: { src: '/blugene/garments/japan-blue-02-front.webp', width: 512, height: 1100 },
    back: { src: '/blugene/garments/japan-blue-02-back.webp', width: 491, height: 1100 },
  },
  {
    maker: 'japanBlue',
    no: '03',
    front: { src: '/blugene/garments/japan-blue-03-front.webp', width: 527, height: 1100 },
    back: { src: '/blugene/garments/japan-blue-03-back.webp', width: 484, height: 1100 },
  },
  {
    maker: 'calikDenim',
    no: '01',
    front: { src: '/blugene/garments/calik-denim-01-front.webp', width: 460, height: 1100 },
    back: { src: '/blugene/garments/calik-denim-01-back.webp', width: 477, height: 1100 },
  },
  {
    maker: 'calikDenim',
    no: '02',
    front: { src: '/blugene/garments/calik-denim-02-front.webp', width: 487, height: 1100 },
    back: { src: '/blugene/garments/calik-denim-02-back.webp', width: 509, height: 1100 },
  },
  {
    maker: 'calikDenim',
    no: '03',
    front: { src: '/blugene/garments/calik-denim-03-front.webp', width: 467, height: 1100 },
    back: { src: '/blugene/garments/calik-denim-03-back.webp', width: 458, height: 1100 },
  },
] as const satisfies readonly ({ maker: GarmentMakerId; no: string } & Record<GarmentView, GarmentPhoto>)[];

/**
 * 행거 레일 선의 자리 — 사진 높이에 대한 비율(%).
 * 모든 사진에서 집게의 맨 위는 높이의 0~1.5%, 허리단의 맨 위는 3.3~5.1% 에 있다(1100px 기준 0~17px · 36~56px).
 * 그 사이인 2% 에 선을 그으면 열두 장 모두 선이 집게를 지나고 허리단에는 닿지 않는다.
 */
export const GARMENT_RAIL_TOP_PERCENT = 2;
