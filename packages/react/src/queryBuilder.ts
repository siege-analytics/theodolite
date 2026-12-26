/* SPDX-License-Identifier: Apache-2.0 */
import type { Field, RuleGroupType } from "react-querybuilder";
import type { QueryGroup } from "@theodolite/core";
import type { builderFieldsFromRegistry } from "@theodolite/query";

export const OPERATORS = [
  { name: "=", label: "=" },
  { name: "!=", label: "!=" },
  { name: "in", label: "in" },
  { name: "notIn", label: "not in" },
  { name: ">", label: ">" },
  { name: ">=", label: ">=" },
  { name: "<", label: "<" },
  { name: "<=", label: "<=" },
  { name: "between", label: "between" },
];

export function toBuilderFields(
  fields: ReturnType<typeof builderFieldsFromRegistry>,
): Field[] {
  return fields.map((field) => ({
    name: field.name,
    value: field.name,
    label: field.label,
  }));
}

export function toBuilderQuery(group: QueryGroup): RuleGroupType {
  return {
    combinator: group.combinator,
    rules: group.rules.map((rule) =>
      "combinator" in rule
        ? toBuilderQuery(rule)
        : {
            field: rule.field,
            operator: rule.operator,
            value: rule.value,
          },
    ),
  };
}

export function sameGroup(left: QueryGroup, right: QueryGroup): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
