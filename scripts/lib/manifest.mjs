// 插件清单校验：规则与宿主 src-tauri/src/plugins/manifest.rs 对齐

import { ALLOWED_PERMISSIONS, API_VERSION } from './catalog.mjs';

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,63}$/;

/**
 * 校验包内 manifest.json。
 * 返回 { errors, warnings, summary }；summary 就是写进索引的那些摘要字段。
 */
export function validateManifest(manifest) {
  const errors = [];
  const warnings = [];

  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return { errors: ['manifest.json 不是对象'], warnings, summary: null };
  }

  if (manifest.apiVersion !== API_VERSION) {
    errors.push(`apiVersion 必须是 "${API_VERSION}"，实际是 ${JSON.stringify(manifest.apiVersion)}`);
  }
  if (typeof manifest.id !== 'string' || !ID_PATTERN.test(manifest.id)) {
    errors.push('id 必须是小写字母数字与 . _ - 组成（2~64 字符），例如 custom.my-card');
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    errors.push('name 不能为空');
  }
  if (typeof manifest.version !== 'string' || !manifest.version.trim()) {
    errors.push('version 不能为空');
  }

  const permissions = Array.isArray(manifest.permissions) ? manifest.permissions : [];
  if (!Array.isArray(manifest.permissions)) {
    errors.push('permissions 必须是数组（没有权限写 []）');
  }
  for (const perm of permissions) {
    if (!ALLOWED_PERMISSIONS.includes(perm)) {
      errors.push(`权限 ${perm} 不在宿主白名单内（可用：${ALLOWED_PERMISSIONS.join(', ')}）`);
    }
  }

  const contributes = manifest.contributes;
  if (!contributes || typeof contributes !== 'object') {
    errors.push('contributes 必须是对象，至少包含 themes 或 cardTypes');
  }

  const themes = Array.isArray(contributes?.themes) ? contributes.themes : [];
  themes.forEach((theme, index) => {
    for (const key of ['id', 'name', 'tokens', 'css']) {
      if (typeof theme?.[key] !== 'string' || !theme[key].trim()) {
        errors.push(`themes[${index}].${key} 不能为空`);
      }
    }
  });

  // 悬浮球皮肤：单个对象（不是数组），id 对应 settings.orbStyle
  const orb = contributes?.orb;
  if (orb !== undefined && orb !== null) {
    if (typeof orb !== 'object' || Array.isArray(orb)) {
      errors.push('contributes.orb 必须是对象（一个插件只贡献一套悬浮球皮肤）');
    } else {
      for (const key of ['id', 'name', 'entry']) {
        if (typeof orb[key] !== 'string' || !orb[key].trim()) {
          errors.push(`contributes.orb.${key} 不能为空`);
        }
      }
      if (typeof orb.id === 'string' && !ID_PATTERN.test(orb.id)) {
        errors.push('contributes.orb.id 必须是小写字母数字与 . _ - 组成（2~64 字符）');
      }
      // entry 是纯 HTML 模板：宿主按 data-orb 绑定挂行为，不做 JS 执行
      if (typeof orb.entry === 'string' && !/\.html?$/i.test(orb.entry)) {
        errors.push('contributes.orb.entry 必须是 HTML 模板（.html）');
      }
      for (const key of ['css', 'tokens']) {
        if (orb[key] !== undefined && (typeof orb[key] !== 'string' || !orb[key].trim())) {
          errors.push(`contributes.orb.${key} 必须是非空相对路径（不需要就别写这个字段）`);
        }
      }
    }
  }

  const cardTypes = Array.isArray(contributes?.cardTypes) ? contributes.cardTypes : [];
  cardTypes.forEach((card, index) => {
    if (typeof card?.typeId !== 'string' || !card.typeId.trim()) {
      errors.push(`cardTypes[${index}].typeId 不能为空`);
    }
    if (typeof card?.title !== 'string' || !card.title.trim()) {
      errors.push(`cardTypes[${index}].title 不能为空`);
    }
    const rendering = card?.rendering ?? 'sandbox';
    if (rendering !== 'sandbox' && rendering !== 'native') {
      errors.push(`cardTypes[${index}].rendering 只能是 sandbox 或 native`);
    }
    if (rendering === 'native') {
      errors.push(`cardTypes[${index}] 声明了 native 渲染；宿主只对官方内置包提供原生映射，第三方插件必须用 sandbox`);
    }
    if (rendering === 'sandbox' && (typeof card?.entry !== 'string' || !card.entry.trim())) {
      errors.push(`cardTypes[${index}] 是沙箱卡片，必须声明 entry（例如 dist/index.html）`);
    }
    // placement：本版宿主只实现 right，left / auto 是预留值；
    // 写 left 不算错误，但要提醒作者当前会按 right 落地
    const placement = card?.placement ?? 'auto';
    if (!['right', 'left', 'auto'].includes(placement)) {
      errors.push(`cardTypes[${index}].placement 只能是 right / left / auto（当前是 ${placement}）`);
    } else if (placement === 'left') {
      warnings.push(`cardTypes[${index}].placement = left 目前宿主只支持 right，实际会落在右栏`);
    }
    const size = card?.defaultSize;
    if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) {
      errors.push(`cardTypes[${index}].defaultSize 必须包含正数的 width 与 height`);
    }
  });

  if (themes.length === 0 && cardTypes.length === 0 && !orb) {
    errors.push(
      'contributes 里既没有 themes、cardTypes 也没有 orb，这个包不会给宿主带来任何东西',
    );
  }

  return {
    errors,
    warnings,
    summary: {
      id: manifest.id,
      // 包内声明的显示名：市场和"已安装"列表都用它，避免出现两个名字
      name: typeof manifest.name === 'string' ? manifest.name : null,
      apiVersion: manifest.apiVersion,
      permissions: [...new Set(permissions)].sort(),
      contributes: {
        themes: themes.length,
        cardTypes: cardTypes.length,
        // 悬浮球皮肤要么 0 要么 1（契约里 contributes.orb 是单个对象）
        orb: orb && typeof orb === 'object' && !Array.isArray(orb) ? 1 : 0,
      },
      uniqueCards: cardTypes.filter((c) => c?.unique === true).map((c) => c.typeId),
      // 去重后的落位集合；没写就是 auto（宿主按 right 处理）
      placements: [
        ...new Set(cardTypes.map((card) => card?.placement ?? 'auto')),
      ].sort(),
      // 是否包含至少一张声明了有效 busContract（非策略禁用且有 API）的卡片
      hasBusContract: cardTypes.some(
        (card) =>
          Boolean(card?.busContract) &&
          card.busContract.disabledByPolicy !== true &&
          Array.isArray(card.busContract.apis) &&
          card.busContract.apis.length > 0,
      ),
    },
  };
}
