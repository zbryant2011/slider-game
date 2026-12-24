import playerTrooperUrl from '../assets/sprites/player_trooper.png';
import enemyDroneUrl from '../assets/sprites/enemy_drone.png';
import enemyRaiderUrl from '../assets/sprites/enemy_raider.png';
import enemyBossUrl from '../assets/sprites/enemy_boss.png';
import lootCrateUrl from '../assets/sprites/loot_crate.png';

export interface SpriteBank {
  player: HTMLImageElement;
  drone: HTMLImageElement;
  raider: HTMLImageElement;
  boss: HTMLImageElement;
  crate: HTMLImageElement;
  ready: boolean;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export async function loadSprites(): Promise<SpriteBank> {
  const [player, drone, raider, boss, crate] = await Promise.all([
    loadImage(playerTrooperUrl),
    loadImage(enemyDroneUrl),
    loadImage(enemyRaiderUrl),
    loadImage(enemyBossUrl),
    loadImage(lootCrateUrl),
  ]);

  return {
    player,
    drone,
    raider,
    boss,
    crate,
    ready: true,
  };
}
