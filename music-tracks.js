// Each source describes the performance used here. The original links identify the audio file.
const goldbergRelease = 'https://archive.org/details/The_Open_Goldberg_Variations-11823';
const goldbergDownload = 'https://archive.org/download/The_Open_Goldberg_Variations-11823/Kimiko_Ishizaka_-_';
const bachRights = '巴赫的原曲已属公有领域。Open Goldberg Variations 项目将这套钢琴录音以 CC0 1.0 发布。';
window.VGTracks = {
  field: {
    title: '格里格 · 晨景',
    description: '木管轮流唱出主题，弦乐渐渐铺开，像目光越过麦浪望向远山。',
    fullTitle: '格里格《培尔·金特》第一组曲，Op. 46：晨景',
    artist: '捷克国家交响乐团，为 Musopen 项目演奏',
    rights: '格里格的原曲已属公有领域。Musopen 将这份乐团录音奉献给公有领域。',
    source: 'https://commons.wikimedia.org/wiki/File:Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_I._Morning_Mood_(Musopen_Symphony).flac',
    original: 'https://upload.wikimedia.org/wikipedia/commons/c/c2/Grieg_-_Peer_Gynt_Suite_No._1%2C_Op._46_-_I._Morning_Mood_%28Musopen_Symphony%29.flac',
    src: 'assets/music/grieg-morning.m4a'
  },
  starry: {
    title: '肖邦 · 降 B 小调夜曲',
    description: '左手的琶音一圈圈流动，右手的旋律越过它，呼应夜空里明亮的旋涡。',
    fullTitle: '肖邦《降 B 小调夜曲》，Op. 9 No. 1',
    artist: 'Olga Gurevich 钢琴独奏 · Musopen《肖邦作品全集》收录',
    rights: '肖邦的原曲已属公有领域。具名录音的文件页记录了 Musopen 的公有领域声明。',
    source: 'https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._1_in_B-flat_minor,_Op._9_No._1_(Olga_Gurevich).flac',
    original: 'https://archive.org/download/musopen-chopin/NocturneOp.9No.1InBFlatMinor.m4a',
    src: 'assets/music/chopin-nocturne-op9-1.m4a'
  },
  sunflowers: {
    title: '巴赫 · 哥德堡变奏曲第一变奏',
    description: '两手交替弹出明快的短句，适合从一朵花跳到下一朵。',
    fullTitle: '巴赫《哥德堡变奏曲》，BWV 988，第一变奏',
    artist: 'Kimiko Ishizaka 钢琴独奏 · 柏林 Teldex 录音棚',
    rights: bachRights,
    source: goldbergRelease,
    original: goldbergDownload+'02_-_Variatio_1_a_1_Clav.mp3',
    src: 'assets/music/bach-goldberg-variation-1.mp3'
  },
  bedroom: {
    title: '巴赫 · 哥德堡变奏曲咏叹调',
    description: '低音走得安稳，旋律在句末从容停顿，给窗边和空椅子留出安静。',
    fullTitle: '巴赫《哥德堡变奏曲》，BWV 988，开篇咏叹调',
    artist: 'Kimiko Ishizaka 钢琴独奏 · 柏林 Teldex 录音棚',
    rights: bachRights,
    source: goldbergRelease,
    original: goldbergDownload+'01_-_Aria.mp3',
    src: 'assets/music/bach-goldberg-aria.mp3'
  },
  irises: {
    title: '巴赫 · E 大调前奏曲',
    description: '钢琴声部轻轻摇曳，彼此穿行，像瓶中斜倚、交叠的花茎。',
    fullTitle: '巴赫《平均律键盘曲集》第一卷，E 大调前奏曲，BWV 854',
    artist: 'Kimiko Ishizaka 钢琴独奏',
    rights: '巴赫的原曲已属公有领域。演奏者在这首曲目的发布页明确将录音以 CC0 发布。',
    source: 'https://kimikoishizaka.bandcamp.com/track/prelude-no-9-in-e-major-bwv-854',
    original: 'https://upload.wikimedia.org/wikipedia/commons/2/2a/Kimiko_Ishizaka_-_Bach-_Well-Tempered_Clavier%2C_Book_1_-_17_Prelude_No._9_in_E_major%2C_BWV_854.flac',
    src: 'assets/music/bach-prelude-bwv854.m4a'
  },
  olive: {
    title: '西班牙吉他曲 · 爱的罗曼史',
    description: '高音旋律沿着反复的琶音伸展，可以跟着一根枝条慢慢画。',
    fullTitle: '《爱的罗曼史》（Romance Anónimo）',
    artist: 'Jim Greeninger 古典吉他独奏',
    rights: '这首吉他曲在 1901 年前已出版，作曲者归属有争议。具体演奏录音的文件页标注 CC0 1.0。',
    source: 'https://commons.wikimedia.org/wiki/File:Romance_An%C3%B3nimo_(Jeux_interdits).ogg',
    original: 'https://upload.wikimedia.org/wikipedia/commons/3/33/Romance_An%C3%B3nimo_%28Jeux_interdits%29.ogg',
    src: 'assets/music/romance-anonimo.mp3'
  }
};
