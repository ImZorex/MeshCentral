{{- define "meshcentral.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "meshcentral.fullname" -}}
{{- printf "%s-%s" .Release.Name (include "meshcentral.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "meshcentral.labels" -}}
app.kubernetes.io/name: {{ include "meshcentral.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}
