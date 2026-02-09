import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Dimensions,
  PanResponder,
  Animated,
  Easing,
  PanResponderInstance,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

// --- 定数・設定 ---
const SCREEN_WIDTH = Dimensions.get('window').width;
const SCREEN_HEIGHT = Dimensions.get('window').height;
const GROUND_HEIGHT = 50;
const GRAVITY = 0.6;
const FRICTION = 0.92;
const BOUNCE = -0.3;

const CAT_BODY_WIDTH = 90;
const CAT_BODY_HEIGHT = 60;
const CAT_ROOT_WIDTH = 90;
const CAT_ROOT_HEIGHT = 80; 

// 足場の初期配置
const INITIAL_PLATFORMS = [
  { id: 1, x: 30,  y: 600, width: 100, height: 15 },
  { id: 2, x: 210, y: 460, width: 100, height: 15 },
  { id: 3, x: 40,  y: 320, width: 100, height: 15 },
  { id: 4, x: 200, y: 180, width: 100, height: 15 },
];

export default function App() {
  const [mode, setMode] = useState<'fish' | 'ball'>('fish');
  const [tick, setTick] = useState(0);

  const modeRef = useRef<'fish' | 'ball'>('fish');
  const catFacing = useRef<'left' | 'right' | 'front'>('front');
  const platformsRef = useRef(JSON.parse(JSON.stringify(INITIAL_PLATFORMS)));

  const cat = useRef({
    x: 130, y: 300, vx: 0, vy: 0,
    isGrounded: false, isDragging: false,
    currentPlatform: null as any,
    animScale: new Animated.Value(1),
  });
  
  const breathAnim = useRef(new Animated.Value(0)).current;
  const wasSleepy = useRef(false);

  const ball = useRef({ active: false, x: 0, y: 0, vx: 0, vy: 0, isHeld: false });
  const fish = useRef({ active: false, x: 0, y: 0 });
  const jumpAnim = useRef({
    active: false, startTime: 0, duration: 0, startX: 0, startY: 0, peakHeight: 0, targetX: 0, targetY: 0,
    type: 'fish' as 'fish' | 'platform' | 'none',
  });

  const heart = useRef({
    active: false, x: 0, y: 0,
    anim: new Animated.Value(0),
  });

  const isHoldingBall = useRef(false);
  const holdStartTime = useRef(0);
  const idleTimer = useRef(60);
  const isNoticing = useRef(false);
  const isSleepy = useRef(false);

  const changeMode = (newMode: 'fish' | 'ball') => {
    setMode(newMode);
    modeRef.current = newMode;
  };

  // ★リセット機能★
  const handleReset = () => {
    // 足場を初期位置に戻す
    platformsRef.current = JSON.parse(JSON.stringify(INITIAL_PLATFORMS));
    
    // アイテムを片付ける
    ball.current.active = false;
    ball.current.isHeld = false;
    isHoldingBall.current = false;
    fish.current.active = false;
    
    // 大福ちゃんを初期位置へ
    cat.current.x = 130;
    cat.current.y = 300;
    cat.current.vx = 0; cat.current.vy = 0;
    cat.current.isGrounded = false;
    cat.current.currentPlatform = null;
    catFacing.current = 'front';
    
    // アニメーションリセット
    jumpAnim.current.active = false;
    isSleepy.current = false;
    wasSleepy.current = false;
    cat.current.animScale.setValue(1);
    
    // ぷよぷよ停止
    stopBreathing();
  };

  // --- PanResponder (大福ちゃん) ---
  const catDragOffset = useRef({ x: 0, y: 0 });
  const catPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt, gestureState) => {
        cat.current.isDragging = true;
        cat.current.vx = 0; cat.current.vy = 0;
        cat.current.isGrounded = false;
        cat.current.currentPlatform = null;
        jumpAnim.current.active = false;
        isSleepy.current = false;
        catFacing.current = 'front';
        if (ball.current.isHeld) throwBall();
        cat.current.animScale.setValue(1);

        catDragOffset.current = {
            x: cat.current.x - gestureState.x0,
            y: cat.current.y - gestureState.y0
        };
      },
      onPanResponderMove: (evt, gestureState) => {
        cat.current.x = gestureState.moveX + catDragOffset.current.x;
        cat.current.y = gestureState.moveY + catDragOffset.current.y;
      },
      onPanResponderRelease: () => {
        cat.current.isDragging = false;
        idleTimer.current = 60;
      },
    })
  ).current;

  // --- PanResponder (足場) ---
  const platformDragOffset = useRef({ x: 0, y: 0 });
  const createPlatformPanResponder = (platId: number) => {
      return PanResponder.create({
          onStartShouldSetPanResponder: () => true,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: (evt, gestureState) => {
              const plat = platformsRef.current.find((p: any) => p.id === platId);
              if (plat) {
                  platformDragOffset.current = {
                      x: plat.x - gestureState.x0,
                      y: plat.y - gestureState.y0
                  };
                  if (cat.current.currentPlatform === plat) {
                    cat.current.currentPlatform = null;
                    cat.current.isGrounded = false;
                    isSleepy.current = false;
                  }
              }
          },
          onPanResponderMove: (evt, gestureState) => {
              const plat = platformsRef.current.find((p: any) => p.id === platId);
              if (plat) {
                  plat.x = gestureState.moveX + platformDragOffset.current.x;
                  plat.y = gestureState.moveY + platformDragOffset.current.y;
              }
          },
      });
  };

  const platformPanResponders = useRef<{ [key: number]: PanResponderInstance }>({});
  platformsRef.current.forEach((p: any) => {
      if (!platformPanResponders.current[p.id]) {
          platformPanResponders.current[p.id] = createPlatformPanResponder(p.id);
      }
  });

  // --- ゲームループ ---
  useEffect(() => {
    let requestID: number;
    const loop = () => {
      updatePhysics(Date.now());
      setTick(prev => prev + 1);
      requestID = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(requestID);
  }, []);

  // --- 物理演算 ---
  const updatePhysics = (timestamp: number) => {
    const c = cat.current; const b = ball.current; const j = jumpAnim.current;
    const currentPlatforms = platformsRef.current;

    if (isSleepy.current && !wasSleepy.current) startBreathing();
    if (!isSleepy.current && wasSleepy.current) stopBreathing();
    wasSleepy.current = isSleepy.current;

    // 1. ボール
    if (b.active && !b.isHeld) {
      b.vy += GRAVITY; b.vx *= 0.98; b.vy *= 0.98;
      b.x += b.vx; b.y += b.vy;
      
      const maxY = SCREEN_HEIGHT - GROUND_HEIGHT - 30;
      if (b.y > maxY) { b.y = maxY; b.vy *= -0.7; if(Math.abs(b.vy)<1) b.vy=0; }
      if (b.x < 0) { b.x = 0; b.vx *= -0.7; }
      if (b.x > SCREEN_WIDTH - 30) { b.x = SCREEN_WIDTH - 30; b.vx *= -0.7; }

      currentPlatforms.forEach((p: any) => {
        if (b.x+15 >= p.x && b.x+15 <= p.x+p.width && b.y+30 >= p.y-5 && b.y+30 <= p.y+15 && b.vy>0) {
          b.y = p.y - 30; b.vy *= -0.7;
        }
      });
    }

    // 2. ジャンプ
    if (j.active) { handleJumpAnim(timestamp); return; }

    // 3. 猫の物理
    if (!c.isDragging) {
      if (!isSleepy.current) {
          c.vy += GRAVITY; c.vx *= FRICTION; c.vy *= FRICTION;
          c.x += c.vx; c.y += c.vy;
      }

      const footOffset = CAT_ROOT_HEIGHT - 5; 
      const maxY = SCREEN_HEIGHT - GROUND_HEIGHT - footOffset;
      let landed = false;

      if (c.vy >= 0) {
        currentPlatforms.forEach((p: any) => {
          const catFootX = c.x + CAT_BODY_WIDTH / 2;
          const catFootY = c.y + footOffset;
          if (catFootX >= p.x && catFootX <= p.x + p.width) {
            if (catFootY >= p.y - 15 && catFootY <= p.y + 20) {
              c.y = p.y - footOffset;
              c.vy = 0; c.vx = 0;
              landed = true;
              c.currentPlatform = p;
            }
          }
        });
      }

      if (!landed && c.y > maxY) {
        c.y = maxY; c.vy = 0; c.vx = 0;
        landed = true;
        c.currentPlatform = null;
      }

      if (c.currentPlatform) {
        const p = c.currentPlatform;
        const catCenter = c.x + CAT_BODY_WIDTH / 2;
        if (catCenter < p.x || catCenter > p.x + p.width) {
          c.currentPlatform = null;
          isSleepy.current = false;
        }
      }
      c.isGrounded = landed;

      if (c.y < 0) { c.y = 0; c.vy *= BOUNCE; }
      if (c.x < 0) { c.x = 0; c.vx *= BOUNCE; }
      if (c.x > SCREEN_WIDTH - CAT_BODY_WIDTH) { c.x = SCREEN_WIDTH - CAT_BODY_WIDTH; c.vx *= BOUNCE; }

      if (!b.isHeld && !isSleepy.current) {
        if (Math.abs(c.vx) > 0.5) catFacing.current = c.vx > 0 ? 'right' : 'left';
        else catFacing.current = 'front';
      } else if (b.isHeld) {
          catFacing.current = 'front'; 
      }

      if (b.active && !isHoldingBall.current && !b.isHeld) {
        const catCX = c.x + CAT_BODY_WIDTH / 2;
        const catCY = c.y + CAT_BODY_HEIGHT / 2 + 10; 
        const dist = Math.sqrt(Math.pow(b.x+15 - catCX, 2) + Math.pow(b.y+15 - catCY, 2));
        if (dist < 55) {
          if (c.isGrounded && !j.active) {
            isHoldingBall.current = true; b.isHeld = true;
            holdStartTime.current = Date.now();
            c.vx = 0; c.vy = 0;
            catFacing.current = 'front';
          } else {
            const kick = 0.2;
            b.vx += (b.x+15 - catCX)*kick + c.vx*1.5;
            b.vy += (b.y+15 - catCY)*kick + c.vy*1.5 - 2;
            c.vx -= (b.x+15 - catCX)*0.05;
          }
        }
      }

      if (c.isGrounded && !isNoticing.current && !isHoldingBall.current) {
        if (modeRef.current === 'ball' && b.active) chaseBallAI();
        else handleIdleBehavior();
      }
    }

    if (isHoldingBall.current && b.active && b.isHeld) {
      b.x = c.x + 30; b.y = c.y + 10; 
      if (timestamp - holdStartTime.current > 500) throwBall();
    }
  };

  const startBreathing = () => {
      Animated.loop(
          Animated.sequence([
              Animated.timing(breathAnim, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
              Animated.timing(breathAnim, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: true })
          ])
      ).start();
  };
  const stopBreathing = () => { breathAnim.stopAnimation(); breathAnim.setValue(0); };

  const handleJumpAnim = (timestamp: number) => {
    const j = jumpAnim.current; const c = cat.current;
    const elapsed = timestamp - j.startTime;
    const progress = Math.min(elapsed / j.duration, 1.0);
    const currentX = j.startX + (j.targetX - j.startX) * progress;
    const heightOffset = 4 * j.peakHeight * progress * (1 - progress);
    const baseY = j.startY + (j.targetY - j.startY) * progress;
    c.x = currentX; c.y = baseY - heightOffset;
    const direction = j.targetX - j.startX;
    if (Math.abs(direction) > 10) catFacing.current = direction > 0 ? 'right' : 'left';
    if (progress >= 1.0) {
      j.active = false;
      if (j.type === 'fish') { eatFish(); c.isGrounded = false; c.vy=0; c.vx=0; }
      else { c.vx=0; c.vy=0; c.isGrounded = true; triggerBounceAnim(); }
    }
  };

  const spawnFish = (x: number, y: number) => { fish.current = { active: true, x: x-12, y: y-12 }; startNoticeSequence(x, y); };
  const spawnBall = (x: number, y: number) => { isHoldingBall.current = false; ball.current = { active: true, x: x-15, y: y-15, vx: 0, vy: -5, isHeld: false }; isSleepy.current = false; };
  const startNoticeSequence = (tx: number, ty: number) => {
    isNoticing.current = true; isSleepy.current = false; cat.current.vx = 0; cat.current.vy = 0;
    catFacing.current = tx > (cat.current.x + CAT_BODY_WIDTH/2) ? 'right' : 'left';
    setTimeout(() => { isNoticing.current = false; startJumpToFish(tx, ty); }, 600);
  };
  const startJumpToFish = (tx: number, ty: number) => {
    if (!fish.current.active) return;
    const j = jumpAnim.current; j.active = true; j.startTime = Date.now();
    j.startX = cat.current.x; j.startY = cat.current.y;
    j.targetX = tx - CAT_BODY_WIDTH/2; j.targetY = ty - CAT_ROOT_HEIGHT + 20; j.type = 'fish';
    const dist = Math.abs(j.targetX - j.startX); j.peakHeight = 150 + Math.abs(cat.current.y - j.targetY) * 0.2;
    j.duration = 500 + dist * 1.2; triggerBounceAnim();
  };

  const eatFish = () => {
    fish.current.active = false;
    triggerBounceAnim();
    spawnHeart();
  };

  const spawnHeart = () => {
      heart.current.active = true;
      heart.current.x = cat.current.x + CAT_BODY_WIDTH / 2 - 10;
      heart.current.y = cat.current.y - 20;
      heart.current.anim.setValue(0);
      Animated.timing(heart.current.anim, { toValue: 1, duration: 1000, useNativeDriver: true }).start(() => { heart.current.active = false; });
  };

  const throwBall = () => { isHoldingBall.current = false; ball.current.isHeld = false; ball.current.vx = (Math.random()-0.5)*12; ball.current.vy = -10-Math.random()*5; cat.current.vy = -3; triggerBounceAnim(); };
  const triggerBounceAnim = () => { cat.current.animScale.setValue(0.8); Animated.spring(cat.current.animScale, { toValue: 1, friction: 3, useNativeDriver: true }).start(); };

  const chaseBallAI = () => {
    const c = cat.current; const b = ball.current;
    let ballPlat = null as any;
    platformsRef.current.forEach((p: any) => { if (Math.abs((b.y+30)-p.y)<30 && Math.abs(b.vy)<2) ballPlat = p; });
    if (ballPlat) { if (c.currentPlatform === ballPlat) hoppingChase(); else startPerfectJumpTo(ballPlat); }
    else { if (c.isGrounded) { if (c.currentPlatform) startPerfectJumpTo(null, b.x); else hoppingChase(); } }
  };
  const hoppingChase = () => {
    const c = cat.current; const b = ball.current;
    const diffX = (b.x+15) - (c.x+CAT_BODY_WIDTH/2);
    if (Math.abs(diffX) > 15) { if (c.isGrounded) { c.vy = -4; c.vx = diffX > 0 ? 3 : -3; } } else { c.vx = 0; }
  };
  const handleIdleBehavior = () => {
    idleTimer.current--;
    if (idleTimer.current < 0) {
        const c = cat.current; isSleepy.current = false;
        if (c.currentPlatform) { if (Math.random()<0.6) isSleepy.current = true; else startPerfectJump(); }
        else {
            const action = Math.floor(Math.random()*5);
            switch(action) {
                case 0: c.vx=-3; if(Math.random()>0.7) c.vy=-3; break;
                case 1: c.vx=3; if(Math.random()>0.7) c.vy=-3; break;
                case 2: break;
                case 3: case 4: startPerfectJump(); break;
            }
        }
        idleTimer.current = isSleepy.current ? 180 : 60 + Math.random()*100;
    }
  };
  const startPerfectJump = () => {
      const c = cat.current; let targetPlat = null; let tFloorX = 0;
      const currentPlatforms = platformsRef.current;
      if (c.currentPlatform) {
          const others = currentPlatforms.filter((p: any) => p !== c.currentPlatform);
          if (others.length > 0 && Math.random() > 0.5) targetPlat = others[Math.floor(Math.random()*others.length)];
          else { targetPlat = null; tFloorX = Math.random() * (SCREEN_WIDTH-CAT_BODY_WIDTH); }
      } else targetPlat = currentPlatforms[Math.floor(Math.random()*currentPlatforms.length)];
      startPerfectJumpTo(targetPlat, tFloorX);
  };
  const startPerfectJumpTo = (targetPlat: any, tFloorX = 0) => {
      const c = cat.current; const j = jumpAnim.current;
      j.active = true; j.startTime = Date.now(); j.startX = c.x; j.startY = c.y; j.type = 'platform';
      let destY, destX;
      if (targetPlat) { destY = targetPlat.y - CAT_ROOT_HEIGHT + 5; destX = targetPlat.x + targetPlat.width/2 - CAT_BODY_WIDTH/2; }
      else { destY = SCREEN_HEIGHT - GROUND_HEIGHT - CAT_ROOT_HEIGHT + 5; destX = tFloorX; }
      j.targetX = destX; j.targetY = destY;
      j.peakHeight = 120 + Math.abs(c.y - destY) * 0.2;
      j.duration = 600 + Math.abs(j.targetX - j.startX) * 1.5;
      triggerBounceAnim();
  };

  const handleScreenPress = (evt: any) => {
      const { pageX, pageY } = evt.nativeEvent;
      // リセットボタンやツールバーのエリアを避ける簡易判定（本来はzIndexで制御するが念のため）
      if (pageY < 120) return; 

      if (modeRef.current === 'fish') { if (!fish.current.active && !isNoticing.current && !jumpAnim.current.active) spawnFish(pageX, pageY); }
      else if (modeRef.current === 'ball') spawnBall(pageX, pageY);
  };

  let faceTransform = { translateX: 0 };
  if (catFacing.current === 'left') faceTransform = { translateX: -6 };
  if (catFacing.current === 'right') faceTransform = { translateX: 6 };

  const tailStyle = [
      styles.catTail, 
      catFacing.current === 'right' ? {left: -4} : catFacing.current === 'left' ? {right: -4} : {left: '45%', marginLeft: -7.5, bottom: 8} 
  ];

  const breathScaleY = breathAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] });
  const breathScaleX = breathAnim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  const breathTranslateY = breathAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 3] });

  const heartOpacity = heart.current.anim.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] });
  const heartTranslateY = heart.current.anim.interpolate({ inputRange: [0, 1], outputRange: [0, -40] });
  const heartScale = heart.current.anim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.5, 1.2, 1] });

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <TouchableOpacity style={styles.touchArea} activeOpacity={1} onPress={handleScreenPress}>
        <View style={styles.floor} />
        <View style={styles.toolbar}>
            <TouchableOpacity style={[styles.toolBtn, mode === 'fish' && styles.activeBtn]} onPress={() => changeMode('fish')}><Text style={styles.emoji}>🐟</Text></TouchableOpacity>
            <TouchableOpacity style={[styles.toolBtn, mode === 'ball' && styles.activeBtn]} onPress={() => changeMode('ball')}><Text style={styles.emoji}>⚽</Text></TouchableOpacity>
        </View>

        {/* ★リセットボタン★ */}
        <View style={styles.resetContainer}>
            <TouchableOpacity style={styles.resetBtn} onPress={handleReset}>
                <Text style={styles.resetBtnText}>!</Text>
            </TouchableOpacity>
            <Text style={styles.resetLabel}>リセット</Text>
        </View>

        {platformsRef.current.map((p: any) => (
            <View
                key={p.id}
                {...platformPanResponders.current[p.id].panHandlers}
                style={[styles.platform, { left: p.x, top: p.y, width: p.width }]}
            />
        ))}

        {fish.current.active && (<Text style={[styles.fish, { left: fish.current.x, top: fish.current.y }]}>🐟</Text>)}
        {ball.current.active && (<View style={[styles.ball, { left: ball.current.x, top: ball.current.y }]} />)}
        {isNoticing.current && (<Text style={[styles.notice, { left: cat.current.x + 40, top: cat.current.y - 30 }]}>!</Text>)}

        {heart.current.active && (
            <Animated.Text style={[styles.heart, { left: heart.current.x, top: heart.current.y, opacity: heartOpacity, transform: [{ translateY: heartTranslateY }, { scale: heartScale }] }]}>
                💕
            </Animated.Text>
        )}

        <Animated.View
            {...catPanResponder.panHandlers}
            style={[
                styles.catRoot,
                { 
                    left: cat.current.x, top: cat.current.y,
                    transform: [{ scale: cat.current.animScale }, { scaleY: breathScaleY }, { scaleX: breathScaleX }, { translateY: breathTranslateY }]
                }
            ]}
        >
            <View style={styles.catShadow} />
            <View style={styles.catBody}>
                <View style={[styles.ear, styles.earLeft]} />
                <View style={[styles.ear, styles.earRight]} />
                <View style={[styles.catFace, { transform: [faceTransform] }]}>
                    <View style={[styles.eye, isSleepy.current && styles.sleepyEye]} />
                    <View style={[styles.eye, isSleepy.current && styles.sleepyEye]} />
                </View>
            </View>
            <View style={tailStyle} />
        </Animated.View>

      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fdfaf5' },
  touchArea: { flex: 1, position: 'relative' },
  floor: { position: 'absolute', bottom: 0, width: '100%', height: GROUND_HEIGHT, backgroundColor: '#bfab99', borderTopWidth: 4, borderTopColor: '#d4c4b5' },
  toolbar: { position: 'absolute', top: 50, left: 20, flexDirection: 'row', gap: 10, zIndex: 100 },
  toolBtn: { width: 50, height: 50, backgroundColor: 'white', borderRadius: 10, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#ddd' },
  activeBtn: { borderColor: '#ffcc00', backgroundColor: '#fffbe0' },
  emoji: { fontSize: 24 },
  
  // ★リセットボタンのスタイル★
  resetContainer: { position: 'absolute', top: 50, right: 20, alignItems: 'center', zIndex: 100 },
  resetBtn: {
      width: 40, height: 40, backgroundColor: '#00bfff', borderRadius: 8,
      justifyContent: 'center', alignItems: 'center',
      borderWidth: 2, borderColor: '#009acd',
  },
  resetBtnText: { color: 'white', fontSize: 24, fontWeight: 'bold' },
  resetLabel: { color: '#ff6b6b', fontSize: 12, marginTop: 4, fontWeight: 'bold' },

  platform: {
    position: 'absolute', height: 15, backgroundColor: '#e6c68b', borderColor: '#bfa068', borderWidth: 2, borderRadius: 6,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.1, shadowRadius: 0, elevation: 4,
    zIndex: 1, 
  },
  fish: { position: 'absolute', fontSize: 24 },
  ball: { position: 'absolute', width: 30, height: 30, backgroundColor: '#ff6b6b', borderRadius: 15, borderWidth: 2, borderColor: '#e05555' },
  notice: { position: 'absolute', fontSize: 30, color: '#ff4500', fontWeight: 'bold' },
  heart: { position: 'absolute', fontSize: 24, color: '#ff6b6b', zIndex: 10 },
  catRoot: { position: 'absolute', width: CAT_ROOT_WIDTH, height: CAT_ROOT_HEIGHT, justifyContent: 'flex-end', zIndex: 2 },
  catShadow: { position: 'absolute', bottom: 2, left: 5, width: 80, height: 8, backgroundColor: 'rgba(0,0,0,0.1)', borderRadius: 4 },
  catBody: { width: CAT_BODY_WIDTH, height: CAT_BODY_HEIGHT, backgroundColor: '#b0b0b0', borderTopLeftRadius: 45, borderTopRightRadius: 45, borderBottomLeftRadius: 35, borderBottomRightRadius: 35, zIndex: 2, marginBottom: 5 },
  ear: { position: 'absolute', top: -5, width: 0, height: 0, backgroundColor: 'transparent', borderStyle: 'solid', borderLeftWidth: 10, borderRightWidth: 10, borderBottomWidth: 20, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: '#b0b0b0' },
  earLeft: { left: 10, transform: [{rotate: '-25deg'}] },
  earRight: { right: 10, transform: [{rotate: '25deg'}] },
  catTail: { position: 'absolute', bottom: 5, width: 15, height: 15, borderRadius: 8, backgroundColor: '#b0b0b0', zIndex: 1 },
  catFace: { position: 'absolute', top: 32, left: '50%', width: 36, height: 10, flexDirection: 'row', justifyContent: 'space-between', marginLeft: -18 },
  eye: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'white' },
  sleepyEye: { height: 2, marginTop: 4, transform: [{scaleX: 1.2}] },
});