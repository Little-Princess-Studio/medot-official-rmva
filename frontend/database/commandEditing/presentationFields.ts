import { type CommandFieldContext, type CommandFieldDefinition, type CommandField, options, text, selectField, refField, numberField, directionOptions, yesNo } from './types';

export function presentationFields({ command, locale }: CommandFieldContext): CommandFieldDefinition | undefined {
  const p=command.parameters, c=command.code;
  const t=(en:string,zh:string)=>text(locale,en,zh);
  const fields:CommandField[]=[];
  const direct=options(locale,['Direct|直接指定','Variables|变量指定']);
  const character=options(locale,['Player|玩家','This event|本事件'],[-1,0]);
  const resource=(index:number,label:string,directory:string,preview:'image'|'face'|'character'|'audio'|'video',indexParameter?:number):CommandField=>({kind:'resource',index,label,directory,preview,indexParameter});
  const duration=(index:number,wait?:number):void=>{fields.push(numberField(index,t('Duration','持续时间'),0,undefined,t('frames (60 = 1 second)','帧（60帧=1秒）')));if(wait!==undefined)fields.push(selectField(wait,t('Wait for completion','等待完成'),yesNo(locale)));};
  const coords=(kind:number,x:number,y:number):void=>{fields.push(p[kind]===1?refField(x,t('X variable','横坐标变量'),'variables'):numberField(x,t('X','横坐标'),0),p[kind]===1?refField(y,t('Y variable','纵坐标变量'),'variables'):numberField(y,t('Y','纵坐标'),0));};
  switch(c){
    case 101: fields.push(resource(0,t('Face','头像'),'Graphics/Faces','face',1),numberField(1,t('Face index','头像序号'),0,7),selectField(2,t('Window background','窗口背景'),options(locale,['Normal|普通','Dim|暗色','Transparent|透明'])),selectField(3,t('Window position','窗口位置'),options(locale,['Top|上','Middle|中','Bottom|下'])));break;
    case 105: fields.push(numberField(0,t('Scroll speed','滚动速度'),1,8),selectField(1,t('Disable fast forward','禁止快进'),yesNo(locale)));break;
    case 201: fields.push(selectField(0,t('Destination source','目的地指定方式'),direct),refField(1,t('Map','地图'),p[0]===1?'variables':'maps'));coords(0,2,3);fields.push(selectField(4,t('Direction','朝向'),directionOptions(locale)),selectField(5,t('Fade','淡出方式'),options(locale,['Black|黑色','White|白色','None|无'])));break;
    case 202: fields.push(selectField(0,t('Vehicle','交通工具'),options(locale,['Boat|小船','Ship|大船','Airship|飞艇'])),selectField(1,t('Location source','位置指定方式'),direct),refField(2,t('Map','地图'),p[1]===1?'variables':'maps'));coords(1,3,4);break;
    case 203: fields.push(refField(0,t('Event','事件'),'events',character),selectField(1,t('Location','位置'),options(locale,['Direct|直接坐标','Variables|变量坐标','Exchange with event|与事件交换'])));if(p[1]===2)fields.push(refField(2,t('Exchange event','交换事件'),'events',character));else coords(1,2,3);fields.push(selectField(4,t('Direction','朝向'),directionOptions(locale)));break;
    case 204: fields.push(selectField(0,t('Direction','方向'),directionOptions(locale,false)),numberField(1,t('Distance','距离'),1,undefined,t('tiles','格')),selectField(2,t('Speed','速度'),options(locale,['1','2','3','4','5','6'],[1,2,3,4,5,6])));break;
    case 212: case 213: fields.push(refField(0,t('Target','目标'),'events',character));fields.push(c===212?refField(1,t('Animation','动画'),'animations'):selectField(1,t('Balloon','气球图标'),options(locale,['Exclamation|惊叹','Question|疑问','Music|音乐','Heart|爱心','Anger|愤怒','Sweat|流汗','Cobweb|烦乱','Silence|沉默','Light bulb|灵光','Sleep|睡眠'],[1,2,3,4,5,6,7,8,9,10])));fields.push(selectField(2,t('Wait','等待完成'),yesNo(locale)));break;
    case 138: fields.push({kind:'tone',index:0,label:t('Window tone','窗口色调')});break;
    case 223: case 224: fields.push({kind:c===223?'tone':'color',index:0,label:c===223?t('Tone','色调'):t('Color','颜色')});duration(1,2);break;
    case 225: fields.push(numberField(0,t('Power','强度'),1,9),numberField(1,t('Speed','速度'),1,9));duration(2,3);break;
    case 230: duration(0);break;
    case 231: case 232: {
      fields.push(refField(0,t('Picture','图片槽位'),'pictures'));
      if(c===231)fields.push(resource(1,t('Picture file','图片文件'),'Graphics/Pictures','image'));
      fields.push(selectField(2,t('Origin','原点'),options(locale,['Upper left|左上','Center|中心'])),selectField(3,t('Position source','位置指定方式'),direct));coords(3,4,5);
      fields.push(numberField(6,t('Scale X','横向缩放'),0,2000,'%'),numberField(7,t('Scale Y','纵向缩放'),0,2000,'%'),numberField(8,t('Opacity','不透明度'),0,255),selectField(9,t('Blend mode','混合方式'),options(locale,['Normal|普通','Add|加法','Subtract|减法'])));if(c===232)duration(10,11);break;
    }
    case 233: fields.push(refField(0,t('Picture','图片槽位'),'pictures'),numberField(1,t('Rotation speed','旋转速度'),-90,90));break;
    case 234: fields.push(refField(0,t('Picture','图片槽位'),'pictures'),{kind:'tone',index:1,label:t('Tone','色调')});duration(2,3);break;
    case 235: fields.push(refField(0,t('Picture','图片槽位'),'pictures'));break;
    case 236: fields.push(selectField(0,t('Weather','天气'),options(locale,['None|无','Rain|雨','Storm|暴风雨','Snow|雪'],['none','rain','storm','snow'])),numberField(1,t('Power','强度'),0,9));duration(2,3);break;
    case 132: case 133: case 241: case 245: case 249: case 250: fields.push({kind:'audio',index:0,label:t('Audio','音频'),directory:c===132||c===241?'Audio/BGM':c===245?'Audio/BGS':c===250?'Audio/SE':'Audio/ME'});break;
    case 242: case 246: fields.push(numberField(0,t('Fade duration','淡出时长'),0,undefined,t('seconds','秒')));break;
    case 261: fields.push(resource(0,t('Movie','影片'),'Movies','video'));break;
    case 282: fields.push(refField(0,t('Tileset','图块集'),'tilesets'));break;
    case 283: fields.push(resource(0,t('Battleback 1','战斗背景一'),'Graphics/Battlebacks1','image'),resource(1,t('Battleback 2','战斗背景二'),'Graphics/Battlebacks2','image'));break;
    case 284: fields.push(resource(0,t('Parallax','远景'),'Graphics/Parallaxes','image'),selectField(1,t('Loop horizontally','横向循环'),yesNo(locale)),selectField(2,t('Loop vertically','纵向循环'),yesNo(locale)));if(p[1]===true)fields.push(numberField(3,t('Horizontal speed','横向速度'),-32,32));if(p[2]===true)fields.push(numberField(4,t('Vertical speed','纵向速度'),-32,32));break;
    case 285: fields.push(refField(0,t('Store in variable','保存到变量'),'variables'),selectField(1,t('Information','信息'),options(locale,['Terrain tag|地形标记','Event ID|事件ID','Tile layer 1|图块第一层','Tile layer 2|图块第二层','Tile layer 3|图块第三层','Region ID|区域ID'])),selectField(2,t('Position source','位置指定方式'),direct));coords(2,3,4);break;
    case 322: fields.push(refField(0,t('Actor','角色'),'actors'),resource(1,t('Character','行走图'),'Graphics/Characters','character',2),numberField(2,t('Character index','行走图序号'),0,7),resource(3,t('Face','头像'),'Graphics/Faces','face',4),numberField(4,t('Face index','头像序号'),0,7));break;
    case 323: fields.push(selectField(0,t('Vehicle','交通工具'),options(locale,['Boat|小船','Ship|大船','Airship|飞艇'])),resource(1,t('Character','行走图'),'Graphics/Characters','character',2),numberField(2,t('Character index','行走图序号'),0,7));break;
    default:return undefined;
  }
  return{fields,change(parameters,index,value){const next=[...parameters];next[index]=value;const source=c===201?0:c===202||c===203?1:c===285?2:c===231||c===232?3:-1;if(index===source&&value!==parameters[index]){const x=c===201||c===203?2:c===202||c===285?3:4;next[x]=value===1?1:0;next[x+1]=value===1?1:0;if(c===201)next[1]=1;if(c===202)next[2]=1;}return next;}};
}
