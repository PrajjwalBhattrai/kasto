import { useState, useCallback } from 'react';

type Errors = { [key: string]: string };

type Rules = {
  [key: string]: (value: any, form?: Record<string, any>) => string | null;
};

export default function useFormValidation(initialErrors: Errors = {}) {
  const [errors, setErrors] = useState<Errors>(initialErrors);

  const validateField = useCallback((name: string, value: any, rules?: Rules, form?: Record<string, any>) => {
    if (!rules) return null;
    const rule = rules[name];
    if (!rule) return null;
    const res = rule(value, form);
    setErrors(prev => ({ ...prev, [name]: res || '' }));
    return res;
  }, []);

  const validateAll = useCallback((form: Record<string, any>, rules?: Rules) => {
    const newErrors: Errors = {};
    if (rules) {
      for (const key of Object.keys(rules)) {
        const res = rules[key](form[key], form);
        if (res) newErrors[key] = res;
      }
    }
    setErrors(newErrors);
    return newErrors;
  }, []);

  const clearField = useCallback((name: string) => {
    setErrors(prev => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  }, []);

  const clearAll = useCallback(() => setErrors({}), []);

  return { errors, setErrors, validateField, validateAll, clearField, clearAll } as const;
}
