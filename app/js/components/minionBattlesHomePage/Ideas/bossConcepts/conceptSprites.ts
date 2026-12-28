/**
 * Concept art for enemies that do not exist yet, in the game's unit icon style: a white glyph on a black disc, grey
 * for detail, one small accent colour. Kept as SVG text so a chosen design can be saved straight to an asset file.
 */

const G = '#9aa1ab';

function icon(body: string): string {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="256" height="256"><circle cx="256" cy="256" r="256" fill="#000"/>${body}</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const CONCEPT_SPRITES = {
    // The Gaol
    jailor: icon(`
        <path d="M126 250 C90 300 92 372 128 412" fill="none" stroke="${G}" stroke-width="16" stroke-dasharray="28 13" stroke-linecap="round"/>
        <path d="M386 250 C422 300 420 372 384 412" fill="none" stroke="${G}" stroke-width="16" stroke-dasharray="28 13" stroke-linecap="round"/>
        <path d="M168 230 C168 120 200 66 256 66 C312 66 344 120 344 230 Z" fill="#fff"/>
        <path d="M200 226 V118 M228 226 V92 M256 226 V86 M284 226 V92 M312 226 V118" stroke="#000" stroke-width="13"/>
        <circle cx="236" cy="172" r="11" fill="#ffb44d"/><circle cx="276" cy="172" r="11" fill="#ffb44d"/>
        <path d="M150 246 H362 L396 330 L352 318 L364 446 H148 L160 318 L116 330 Z" fill="#fff"/>
        <path d="M176 300 H336 M172 384 H340" stroke="#000" stroke-opacity=".45" stroke-width="12"/>
        <circle cx="256" cy="344" r="30" fill="none" stroke="#000" stroke-width="12"/>
        <path d="M256 374 V424 M256 402 H276 M256 420 H272" stroke="#000" stroke-width="11"/>`),
    turnkey: icon(`
        <path d="M150 420 C150 300 178 240 232 226 C176 206 176 98 256 94 C336 98 336 206 280 226 C334 240 344 300 344 420 Z" fill="#fff"/>
        <circle cx="230" cy="160" r="13" fill="#000"/><circle cx="282" cy="160" r="13" fill="#000"/>
        <path d="M180 290 H322 M176 340 H330" stroke="${G}" stroke-width="13" stroke-dasharray="24 10"/>
        <g transform="translate(372 256) rotate(12)"><circle r="42" fill="none" stroke="#ffb44d" stroke-width="18"/><path d="M0 42 V168 M0 118 H34 M0 158 H40" stroke="#ffb44d" stroke-width="18" stroke-linecap="round"/></g>`),
    rat: icon(`
        <path d="M96 330 C110 236 210 196 300 218 C348 170 398 196 392 236 C428 262 438 300 416 330 C390 352 330 346 300 356 H150 C118 356 96 348 96 330 Z" fill="#fff"/>
        <circle cx="372" cy="282" r="11" fill="#ffb44d"/><path d="M100 330 C60 340 52 390 92 404 C132 416 150 396 190 402" fill="none" stroke="${G}" stroke-width="14" stroke-linecap="round"/>`),
    stake: icon(`<circle cx="256" cy="256" r="120" fill="${G}"/><circle cx="256" cy="256" r="74" fill="#000"/><path d="M256 80 V432 M80 256 H432" stroke="#fff" stroke-width="30" stroke-linecap="round"/><circle cx="256" cy="256" r="34" fill="#ffb44d"/>`),
    // The Rampart
    rampart: icon(`
        <path d="M112 128 H168 V92 H216 V128 H296 V92 H344 V128 H400 V416 H112 Z" fill="#fff"/>
        <path d="M112 196 H400 M112 264 H400 M112 336 H400 M184 128 V196 M328 128 V196 M144 196 V264 M368 196 V264 M184 264 V336 M328 264 V336 M150 336 V416 M362 336 V416" stroke="#000" stroke-opacity=".38" stroke-width="9"/>
        <path d="M176 212 L238 232 V252 H176 Z M336 212 L274 232 V252 H336 Z" fill="#000"/>
        <circle cx="212" cy="238" r="9" fill="#ff7a3d"/><circle cx="300" cy="238" r="9" fill="#ff7a3d"/>
        <path d="M206 416 V346 C206 314 306 314 306 346 V416 Z" fill="#000"/>
        <path d="M232 416 V326 M256 416 V322 M280 416 V326 M206 362 H306 M206 392 H306" stroke="${G}" stroke-width="10"/>`),
    brickling: icon(`
        <g stroke="#000" stroke-width="10"><rect x="136" y="236" width="150" height="86" rx="8" fill="#fff" transform="rotate(-6 210 280)"/><rect x="236" y="164" width="140" height="82" rx="8" fill="#fff" transform="rotate(9 306 204)"/><rect x="246" y="300" width="146" height="84" rx="8" fill="${G}" transform="rotate(4 320 340)"/></g>
        <circle cx="284" cy="200" r="11" fill="#ff7a3d"/><circle cx="330" cy="208" r="11" fill="#ff7a3d"/>
        <path d="M168 342 L152 396 M352 392 L364 432" stroke="#fff" stroke-width="20" stroke-linecap="round"/>`),
    gargoyle: icon(`
        <path d="M256 180 C206 96 96 104 62 176 C108 176 114 214 106 246 C150 226 176 246 184 284 Z" fill="${G}"/>
        <path d="M256 180 C306 96 416 104 450 176 C404 176 398 214 406 246 C362 226 336 246 328 284 Z" fill="${G}"/>
        <path d="M196 170 L182 112 L226 140 H286 L330 112 L316 170 C334 214 304 246 306 262 C356 290 356 376 330 426 H182 C156 376 156 290 206 262 C208 246 178 214 196 170 Z" fill="#fff"/>
        <path d="M214 188 L244 200 M298 188 L268 200" stroke="#000" stroke-width="13" stroke-linecap="round"/><path d="M226 230 L240 242 L256 230 L272 242 L286 230" fill="none" stroke="#000" stroke-width="10"/>
        <circle cx="232" cy="206" r="6" fill="#ff7a3d"/><circle cx="280" cy="206" r="6" fill="#ff7a3d"/>`),
    buttress: icon(`
        <path d="M118 426 L196 150 H316 L394 426 H320 L298 300 H214 L192 426 Z" fill="#fff"/>
        <path d="M184 196 H328 M170 246 H342 M156 300 H214 M298 300 H356 M142 352 H200 M312 352 H370" stroke="#000" stroke-opacity=".4" stroke-width="10"/>
        <path d="M180 110 H332 V152 H180 Z" fill="${G}"/><circle cx="230" cy="222" r="10" fill="#ff7a3d"/><circle cx="282" cy="222" r="10" fill="#ff7a3d"/>`),
    // The King's Rest
    lady: icon(`
        <path d="M256 60 C166 60 146 160 142 256 C136 340 108 398 92 436 H420 C404 398 376 340 370 256 C366 160 346 60 256 60 Z" fill="${G}" fill-opacity=".55"/>
        <path d="M256 92 C206 92 192 138 192 180 C192 226 224 250 256 250 C288 250 320 226 320 180 C320 138 306 92 256 92 Z" fill="#fff"/>
        <path d="M212 178 C222 188 236 188 244 178 M268 178 C276 188 290 188 300 178" fill="none" stroke="#000" stroke-width="9" stroke-linecap="round"/>
        <path d="M242 220 C250 226 262 226 270 220" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round"/>
        <path d="M200 262 C222 278 290 278 312 262 L356 436 H156 Z" fill="#fff"/>
        <path d="M256 306 V360" stroke="#000" stroke-width="22" stroke-linecap="round"/><path d="M256 296 C240 274 256 262 256 244 C268 262 274 274 256 296 Z" fill="#8fb8ff" stroke="#000" stroke-width="6"/>
        <path d="M206 360 C230 344 282 344 306 360" fill="none" stroke="${G}" stroke-width="16" stroke-linecap="round"/>`),
    maid: icon(`
        <path d="M168 150 C168 90 208 70 256 70 C304 70 344 90 344 150 L356 236 C330 214 316 176 312 156 H200 C196 176 182 214 156 236 Z" fill="${G}"/>
        <circle cx="256" cy="180" r="58" fill="#fff"/><path d="M226 180 H246 M266 180 H286" stroke="#000" stroke-width="10" stroke-linecap="round"/>
        <path d="M206 246 H306 L352 436 H160 Z" fill="#fff"/><path d="M220 262 H292 L306 414 H206 Z" fill="${G}" fill-opacity=".55"/>
        <path d="M120 326 C160 296 200 316 232 306 L240 356 C200 366 150 372 124 366 Z" fill="#fff" stroke="#000" stroke-width="8"/><path d="M128 346 H232" stroke="#8fb8ff" stroke-width="8"/>`),
    candle: icon(`
        <path d="M256 60 C214 128 206 150 224 184 C232 200 280 200 288 184 C306 150 298 128 256 60 Z" fill="#8fb8ff"/><path d="M256 112 C240 144 240 160 248 172 H264 C272 160 272 144 256 112 Z" fill="#fff"/>
        <path d="M204 206 H308 V380 H204 Z" fill="#fff"/><path d="M204 206 H308 V228 C300 250 288 250 282 232 C276 270 258 270 252 236 C244 256 232 256 226 238 C220 252 208 252 204 236 Z" fill="${G}"/>
        <path d="M224 300 C232 308 242 308 248 300 M266 300 C272 308 282 308 290 300" fill="none" stroke="#000" stroke-width="8" stroke-linecap="round"/>
        <path d="M150 380 H362 L336 424 H176 Z" fill="${G}"/>`),
    ram: icon(`
        <path d="M150 300 C120 210 180 150 230 172 C250 130 330 130 344 176 C400 170 420 240 384 280 C408 330 360 372 318 356 H200 C160 366 140 334 150 300 Z" fill="#fff"/>
        <path d="M128 208 C150 176 200 190 202 238 C204 280 172 300 142 296 C108 290 104 240 128 208 Z" fill="#000" stroke="#fff" stroke-width="10"/>
        <path d="M186 206 C230 196 246 246 214 262 C196 270 182 254 192 240" fill="none" stroke="${G}" stroke-width="18" stroke-linecap="round"/>
        <circle cx="142" cy="238" r="8" fill="#8fb8ff"/><path d="M206 360 V424 M250 360 V430 M308 360 V424" stroke="#fff" stroke-width="22" stroke-linecap="round"/>`),
    bolster: icon(`
        <path d="M92 210 C120 180 160 196 200 190 H312 C352 196 392 180 420 210 C404 246 404 288 420 326 C392 356 352 340 312 346 H200 C160 340 120 356 92 326 C108 288 108 246 92 210 Z" fill="#fff"/>
        <path d="M170 262 C200 300 312 300 342 262 L326 300 L304 282 L282 306 L256 286 L230 306 L208 282 L186 300 Z" fill="#000"/>
        <circle cx="214" cy="232" r="10" fill="#8fb8ff"/><circle cx="298" cy="232" r="10" fill="#8fb8ff"/><path d="M92 210 L60 184 M92 326 L58 352 M420 210 L452 184 M420 326 L454 352" stroke="${G}" stroke-width="14" stroke-linecap="round"/>`),
    // The King's Shadow
    shadowKing: icon(`
        <path d="M156 196 L140 96 L196 146 L256 72 L316 146 L372 96 L356 196 Z" fill="none" stroke="#fff" stroke-width="13" stroke-linejoin="round"/>
        <path d="M168 210 C168 300 210 320 256 320 C302 320 344 300 344 210 Z" fill="#17131f" stroke="#fff" stroke-width="12"/>
        <path d="M206 236 L240 250 M306 236 L272 250" stroke="#c9b3ff" stroke-width="15" stroke-linecap="round"/>
        <path d="M200 322 C140 340 96 400 60 452 C130 420 160 440 200 420 C224 452 288 452 312 420 C352 440 382 420 452 452 C416 400 372 340 312 322 C280 340 232 340 200 322 Z" fill="#17131f" stroke="#fff" stroke-width="12" stroke-linejoin="round"/>`),
    shade: icon(`
        <path d="M256 92 C196 92 172 142 172 204 C172 300 142 356 116 420 C162 392 184 410 206 432 C222 404 244 404 256 432 C268 404 290 404 306 432 C328 410 350 392 396 420 C370 356 340 300 340 204 C340 142 316 92 256 92 Z" fill="#17131f" stroke="#fff" stroke-width="13" stroke-linejoin="round"/>
        <path d="M216 196 L244 208 M296 196 L268 208" stroke="#c9b3ff" stroke-width="15" stroke-linecap="round"/>`),
    lamplighter: icon(`
        <path d="M156 424 C156 306 184 250 236 236 C184 216 184 110 262 106 C340 110 338 216 286 236 C330 250 340 306 340 424 Z" fill="#fff"/>
        <circle cx="238" cy="170" r="13" fill="#000"/><circle cx="288" cy="170" r="13" fill="#000"/>
        <path d="M376 120 V436" stroke="${G}" stroke-width="16" stroke-linecap="round"/><path d="M340 74 H412 L400 142 H352 Z" fill="#ffd36b" stroke="#fff" stroke-width="10"/><path d="M322 306 L376 284" stroke="#fff" stroke-width="22" stroke-linecap="round"/>`),
    moth: icon(`
        <path d="M250 250 C190 130 70 130 74 204 C78 262 146 274 190 268 C130 288 120 360 166 376 C212 390 244 330 250 288 Z" fill="#fff"/><path d="M262 250 C322 130 442 130 438 204 C434 262 366 274 322 268 C382 288 392 360 346 376 C300 390 268 330 262 288 Z" fill="#fff"/>
        <circle cx="138" cy="206" r="18" fill="#000"/><circle cx="374" cy="206" r="18" fill="#000"/><path d="M256 210 V368" stroke="${G}" stroke-width="28" stroke-linecap="round"/><path d="M250 200 C236 160 210 150 196 152 M262 200 C276 160 302 150 316 152" fill="none" stroke="${G}" stroke-width="10" stroke-linecap="round"/><circle cx="256" cy="212" r="7" fill="#ffd36b"/>`),
    snuffer: icon(`
        <path d="M150 434 C150 300 190 262 256 262 C322 262 362 300 362 434 Z" fill="#fff"/>
        <path d="M256 62 L356 250 H156 Z" fill="${G}" stroke="#fff" stroke-width="12" stroke-linejoin="round"/><path d="M196 250 C210 286 302 286 316 250 Z" fill="#000"/>
        <circle cx="236" cy="260" r="8" fill="#c9b3ff"/><circle cx="276" cy="260" r="8" fill="#c9b3ff"/><path d="M196 330 C216 350 296 350 316 330 M190 384 C220 402 292 402 322 384" fill="none" stroke="${G}" stroke-width="12"/>`),
    // The Fallen King
    straw: icon(`
        <path d="M256 210 V446 M196 446 H316" stroke="${G}" stroke-width="22" stroke-linecap="round"/>
        <path d="M112 236 H400" stroke="#fff" stroke-width="44" stroke-linecap="round"/>
        <path d="M196 206 H316 L330 366 H182 Z" fill="#fff"/><path d="M190 300 H322 M224 212 L214 360 M288 212 L298 360" stroke="#000" stroke-opacity=".4" stroke-width="10"/>
        <circle cx="256" cy="138" r="62" fill="#fff"/><path d="M200 172 C232 192 280 192 312 172" fill="none" stroke="#d8b46a" stroke-width="16"/>
        <path d="M222 118 L242 138 M242 118 L222 138 M270 118 L290 138 M290 118 L270 138" stroke="#000" stroke-width="9" stroke-linecap="round"/>`),
    fallenKing: icon(`
        <path d="M92 446 C96 340 130 268 196 246 H316 C382 268 416 340 420 446 Z" fill="${G}"/>
        <path d="M176 446 C176 356 196 296 256 280 C316 296 336 356 336 446 Z" fill="#fff"/>
        <path d="M150 262 C184 300 328 300 362 262 L346 330 C306 312 206 312 166 330 Z" fill="#fff" stroke="#000" stroke-width="8"/>
        <path d="M190 152 C190 238 220 268 256 268 C292 268 322 238 322 152 Z" fill="#fff"/>
        <path d="M206 218 C222 300 290 300 306 218 C292 236 220 236 206 218 Z" fill="${G}"/>
        <path d="M176 164 L160 60 L212 112 L256 40 L300 112 L352 60 L336 164 Z" fill="#fff" stroke="#000" stroke-width="9" stroke-linejoin="round"/>
        <circle cx="256" cy="128" r="13" fill="#a78bfa"/><path d="M186 146 H326" stroke="#000" stroke-width="7"/>
        <circle cx="232" cy="194" r="12" fill="#000"/><circle cx="280" cy="194" r="12" fill="#000"/><circle cx="232" cy="194" r="5" fill="#a78bfa"/><circle cx="280" cy="194" r="5" fill="#a78bfa"/>
        <path d="M256 330 V430 M230 366 H282" stroke="#000" stroke-opacity=".5" stroke-width="13" stroke-linecap="round"/>`),
} as const;

export type ConceptSpriteKey = keyof typeof CONCEPT_SPRITES;
