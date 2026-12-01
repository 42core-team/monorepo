#include "Wall.h"

Wall::Wall() : Object(Config::game().wallHp, ObjectType::Wall)
{
}

void Wall::tick(unsigned long long tickCount)
{
	const auto &cfg = Config::game();
	if (cfg.wallDecayInterval == 0 || cfg.wallDecayAmount == 0)
		return;
	if (tickCount < cfg.wallDecayStartTick || (tickCount - cfg.wallDecayStartTick) % cfg.wallDecayInterval != 0)
		return;

	const int hp = this->getHP();
	if (hp <= 0)
		return;
	const bool dies = static_cast<long long>(hp) <= static_cast<long long>(cfg.wallDecayAmount);
	this->setHP(dies ? 0 : hp - static_cast<int>(cfg.wallDecayAmount));
	if (dies)
		Stats::instance().inc(stat_keys::walls_decayed);
}

void Wall::damage(Object *attacker, unsigned int damage)
{
	(void)attacker;

	this->setHP(this->getHP() - damage);

	Stats::instance().inc(stat_keys::damage_walls, damage);
}
