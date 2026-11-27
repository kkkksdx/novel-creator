export interface GenreTemplate {
  id: string;
  profile: 'webnovel' | 'literary';
  name: string;
  genre: string;
  /** 一句话起点，直接填进「卖点」 */
  loglineSample: string;
  /** 该类型的必备桥段，供 Agent 生成时参考 */
  requiredBeats: string[];
  /** 该类型最容易写坏的地方 */
  antiPatterns: string[];
}

export const TEMPLATES: GenreTemplate[] = [
  {
    id: 'apocalypse-survival',
    profile: 'webnovel',
    name: '末世求生',
    genre: '末世',
    loglineSample: '灾变第七年，一个守着旧书店的人靠配给券活了下来',
    requiredBeats: ['灾变爆发与规则突变', '生存资源争夺', '第一次人性抉择', '建立临时据点', '秩序重建与代价'],
    antiPatterns: ['威胁恒定不变，主角一路平推', '物资无限，失去生存压力', '配角只为送死存在'],
  },
  {
    id: 'cultivation-comeback',
    profile: 'webnovel',
    name: '修仙逆袭',
    genre: '仙侠',
    loglineSample: '被逐出师门的杂役，手里只有一册残缺的功法',
    requiredBeats: ['受辱与退婚', '意外获得传承', '小境界突破立威', '宗门大比翻盘', '更高层势力的注视'],
    antiPatterns: ['突破没有代价，纯数值堆砌', '打脸循环重复，冲突不升级', '反派智商随剧情下降'],
  },
  {
    id: 'urban-awakening',
    profile: 'webnovel',
    name: '都市异能',
    genre: '都市',
    loglineSample: '普通人某天发现自己能听见别人没说出口的话',
    requiredBeats: ['平凡生活被打破', '能力初显与失控', '秘密组织介入', '能力的代价显现', '身份暴露的抉择'],
    antiPatterns: ['能力没有边界与代价', '装逼打脸成为唯一爽点', '感情线工具化'],
  },
  {
    id: 'mystery-deduction',
    profile: 'webnovel',
    name: '悬疑推理',
    genre: '悬疑',
    loglineSample: '一桩已经结案的旧案，因一封迟到十年的信重新打开',
    requiredBeats: ['案件引入与异常细节', '第一条误导线索', '嫌疑人的不在场证明', '关键物证反转', '真相与代价'],
    antiPatterns: ['侦探凭空全知', '凶手毫无伏笔，纯靠反转', '线索靠巧合推进'],
  },
  {
    id: 'farming-management',
    profile: 'webnovel',
    name: '种田经营',
    genre: '种田',
    loglineSample: '荒年里的寡妇带着三个孩子，把三亩薄田种成了全村的口粮',
    requiredBeats: ['濒临绝境的起点', '第一次技术改良见效', '同村或同行的打压', '规模扩张带来新问题', '从自足到庇护他人'],
    antiPatterns: ['金手指过强，一路无阻力暴富', '技术细节含糊，靠“神奇配方”带过', '配角只会拖后腿'],
  },
  {
    id: 'infinite-loop',
    profile: 'webnovel',
    name: '无限流',
    genre: '无限流',
    loglineSample: '被拉进一个只能靠规则活命的副本，每轮都要重新认识队友',
    requiredBeats: ['首次进入副本', '规则揭示与试错', '队友的背叛或牺牲', '规则被打破的真相', '背后主控者的动机'],
    antiPatterns: ['规则前后矛盾，作者随时改设定', '副本之间没有主线牵连', '主角靠运气过关'],
  },
  {
    id: 'rural-family',
    profile: 'literary',
    name: '乡土家族',
    genre: '乡土',
    loglineSample: '老宅拆迁前的最后一个月，四个子女轮流回来照看父亲',
    requiredBeats: ['一个具体的空间或物件', '代际观念的正面碰撞', '一件旧事被重新提起', '某个人选择离开或留下'],
    antiPatterns: ['把乡土写成风景明信片', '用说教代替冲突', '结局强行和解'],
  },
  {
    id: 'urban-solitude',
    profile: 'literary',
    name: '城市孤独',
    genre: '城市',
    loglineSample: '夜班便利店的店员，记得每个常客买什么，却没人记得她',
    requiredBeats: ['重复的日常与微小异常', '一次短暂的交集', '交集的破裂', '回归日常但已不同'],
    antiPatterns: ['把孤独写成金句堆砌', '人物只是情绪的容器', '结尾抖机灵'],
  },
  {
    id: 'coming-of-age',
    profile: 'literary',
    name: '少年成长',
    genre: '成长',
    loglineSample: '中考前的那个夏天，他开始替生病的父亲去工地',
    requiredBeats: ['一次被迫的承担', '同伴关系的裂痕', '对成人世界的第一次清醒认知', '选择成为什么样的人'],
    antiPatterns: ['成长靠事件堆叠，没有内在变化', '成年人全是反派', '结尾口号式升华'],
  },
  {
    id: 'illness-farewell',
    profile: 'literary',
    name: '疾病与告别',
    genre: '现实',
    loglineSample: '确诊之后，她开始一件件处理自己留下的东西',
    requiredBeats: ['诊断与最初的否认', '向身边人隐瞒或坦白', '具体事务的处理（钱、物、话）', '一次未完成的告别'],
    antiPatterns: ['把病痛写成苦难展览', '回避具体的现实细节', '用奇迹治愈消解主题'],
  },
];

export function templatesFor(profile: GenreTemplate['profile']): GenreTemplate[] {
  return TEMPLATES.filter((template) => template.profile === profile);
}

export function getTemplate(id: string): GenreTemplate | undefined {
  return TEMPLATES.find((template) => template.id === id);
}

export const PROFILE_LABEL: Record<GenreTemplate['profile'], string> = {
  webnovel: '网文',
  literary: '文学向',
};
