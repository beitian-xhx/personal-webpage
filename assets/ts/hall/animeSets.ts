export type AnimePrint = { file: string; ratio: number; title: string }
export type AnimePhotoSet = {
    id: string
    name: string
    accent: string
    portraits: AnimePrint[]
    landscapes: AnimePrint[]
}

// 3 curated anime gallery sets (35 WebP artworks from the site's photo wall, 12 museum wall frames per set).
// Every landscape slot uses genuine wide-aspect artworks (ratio >= 1.61) so hero frames have zero empty side bands.
export const animePhotoSets: AnimePhotoSet[] = [
    {
        id: 'starlight',
        name: '星穹精选',
        accent: '#7cd8ff',
        portraits: [
            { file: 'textures/hall/anime/gallery-01.webp', ratio: 0.562, title: '知更鸟 · Robin' },
            { file: 'textures/hall/anime/gallery-02.webp', ratio: 0.562, title: '爻光' },
            { file: 'textures/hall/anime/gallery-03.webp', ratio: 0.562, title: '饮月' },
            { file: 'textures/hall/anime/gallery-04.webp', ratio: 0.707, title: '星海序曲' },
            { file: 'textures/hall/anime/gallery-05.webp', ratio: 0.750, title: '光影瞬间' },
            { file: 'textures/hall/anime/gallery-06.webp', ratio: 0.671, title: '蓝调幻想' },
            { file: 'textures/hall/anime/gallery-07.webp', ratio: 0.715, title: '微光记事' },
            { file: 'textures/hall/anime/gallery-08.webp', ratio: 0.750, title: '晴空午后' },
            { file: 'textures/hall/anime/gallery-09.webp', ratio: 0.743, title: '夏风掠影' },
            { file: 'textures/hall/anime/gallery-10.webp', ratio: 0.707, title: '梦境留白' }
        ],
        landscapes: [
            { file: 'textures/hall/anime/gallery-11.webp', ratio: 1.617, title: '黑曜石奶奶' },
            { file: 'textures/hall/anime/gallery-12.webp', ratio: 1.779, title: '星穹三周年' }
        ]
    },
    {
        id: 'reverie',
        name: '幻想诗篇',
        accent: '#f0c478',
        portraits: [
            { file: 'textures/hall/anime/gallery-13.webp', ratio: 0.727, title: '星夜浮光' },
            { file: 'textures/hall/anime/gallery-14.webp', ratio: 0.670, title: '苍穹回响' },
            { file: 'textures/hall/anime/gallery-15.webp', ratio: 0.679, title: '琉璃绘卷' },
            { file: 'textures/hall/anime/gallery-16.webp', ratio: 0.562, title: '月色独白' },
            { file: 'textures/hall/anime/gallery-17.webp', ratio: 0.709, title: '薄暮余晖' },
            { file: 'textures/hall/anime/gallery-18.webp', ratio: 0.612, title: '流云彼端' },
            { file: 'textures/hall/anime/gallery-19.webp', ratio: 0.727, title: '绯色手记' },
            { file: 'textures/hall/anime/gallery-20.webp', ratio: 0.552, title: '夜色微澜' },
            { file: 'textures/hall/anime/gallery-21.webp', ratio: 0.563, title: '星轨轻语' },
            { file: 'textures/hall/anime/gallery-22.webp', ratio: 0.707, title: '风起之时' }
        ],
        landscapes: [
            { file: 'textures/hall/anime/gallery-23.webp', ratio: 2.124, title: '远空画卷' },
            { file: 'textures/hall/anime/gallery-24.webp', ratio: 2.175, title: '次元视界' }
        ]
    },
    {
        id: 'twilight',
        name: '星海拾光',
        accent: '#7ce8cf',
        portraits: [
            { file: 'textures/hall/anime/gallery-25.webp', ratio: 0.667, title: '流岚绘卷' },
            { file: 'textures/hall/anime/gallery-26.webp', ratio: 0.624, title: '晨光掠影' },
            { file: 'textures/hall/anime/gallery-27.webp', ratio: 0.667, title: '星尘漫步' },
            { file: 'textures/hall/anime/gallery-28.webp', ratio: 0.713, title: '光年之外' },
            { file: 'textures/hall/anime/gallery-29.webp', ratio: 0.670, title: '白昼流星' },
            { file: 'textures/hall/anime/gallery-30.webp', ratio: 0.707, title: '云端诗行' },
            { file: 'textures/hall/anime/gallery-31.webp', ratio: 0.707, title: '晴日风信' },
            { file: 'textures/hall/anime/gallery-32.webp', ratio: 0.685, title: '夏末星海' },
            { file: 'textures/hall/anime/gallery-33.webp', ratio: 0.562, title: '流光帧影' },
            { file: 'textures/hall/anime/gallery-34.webp', ratio: 0.562, title: '微风记忆' }
        ],
        landscapes: [
            { file: 'textures/hall/anime/gallery-12.webp', ratio: 1.779, title: '星穹三周年' },
            { file: 'textures/hall/anime/gallery-23.webp', ratio: 2.124, title: '远空画卷' }
        ]
    }
]
