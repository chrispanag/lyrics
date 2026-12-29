package api

import (
	"encoding/json"
	"strings"
)

type optionalString struct {
	Set   bool
	Value *string
}

func (o *optionalString) UnmarshalJSON(data []byte) error {
	o.Set = true

	if string(data) == "null" {
		o.Value = nil
		return nil
	}

	var s string
	if err := json.Unmarshal(data, &s); err != nil {
		return err
	}

	if trimmed := strings.TrimSpace(s); trimmed != "" {
		o.Value = &trimmed
	} else {
		o.Value = nil
	}
	return nil
}

type optionalBool struct {
	Set   bool
	Value bool
}

func (o *optionalBool) UnmarshalJSON(data []byte) error {
	if string(data) == "null" {
		return nil
	}
	o.Set = true
	return json.Unmarshal(data, &o.Value)
}

func (o *optionalBool) ptr() *bool {
	if !o.Set {
		return nil
	}
	return &o.Value
}
