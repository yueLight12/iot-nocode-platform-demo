import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler, MinMaxScaler
from sklearn.feature_selection import SelectKBest, f_classif, f_regression


def _safe_float(value):
    if pd.isna(value):
        return None
    v = float(value)
    return v if np.isfinite(v) else None


def _safe_int(value):
    if pd.isna(value):
        return None
    return int(value)


def analyze(df: pd.DataFrame, max_categories: int = 20, max_correlations: int = 30):
    numeric_cols = df.select_dtypes(include=['number']).columns.tolist()
    datetime_cols = df.select_dtypes(include=['datetime64[ns]', 'datetime64[ns, UTC]']).columns.tolist()
    categorical_cols = [c for c in df.columns.tolist() if c not in numeric_cols and c not in datetime_cols]

    missing_counts = df.isnull().sum().astype(int).to_dict()
    missing_pct = ((df.isnull().mean() * 100.0).round(2)).to_dict()

    numeric_summary = {}
    numeric_histograms = {}
    for col in numeric_cols:
        series = pd.to_numeric(df[col], errors='coerce').replace([np.inf, -np.inf], np.nan)
        clean = series.dropna()

        numeric_summary[col] = {
            'count': _safe_int(series.count()),
            'mean': _safe_float(series.mean()),
            'std': _safe_float(series.std()),
            'min': _safe_float(series.min()),
            'q25': _safe_float(series.quantile(0.25)),
            'median': _safe_float(series.median()),
            'q75': _safe_float(series.quantile(0.75)),
            'max': _safe_float(series.max()),
        }

        histogram = []
        if len(clean) > 1:
            bins = min(20, max(5, int(np.sqrt(len(clean)))))
            counts, edges = np.histogram(clean, bins=bins)
            histogram = [
                {
                    'bin_start': float(edges[i]),
                    'bin_end': float(edges[i + 1]),
                    'count': int(counts[i]),
                }
                for i in range(len(counts))
            ]
        numeric_histograms[col] = histogram

    categorical_summary = {}
    for col in categorical_cols:
        vc = df[col].astype('object').where(df[col].notna(), '__NULL__').value_counts(dropna=False).head(max_categories)
        categorical_summary[col] = [
            {'value': str(k), 'count': int(v)}
            for k, v in vc.items()
        ]

    top_correlations = []
    if len(numeric_cols) >= 2:
        corr_df = df[numeric_cols].corr(numeric_only=True)
        pairs = []
        for i in range(len(numeric_cols)):
            for j in range(i + 1, len(numeric_cols)):
                c1 = numeric_cols[i]
                c2 = numeric_cols[j]
                corr_val = corr_df.loc[c1, c2]
                if pd.notna(corr_val):
                    pairs.append({'col_a': c1, 'col_b': c2, 'correlation': float(corr_val)})
        pairs.sort(key=lambda x: abs(x['correlation']), reverse=True)
        top_correlations = pairs[:max_correlations]

    return {
        'shape': [int(df.shape[0]), int(df.shape[1])],
        'columns': df.columns.tolist(),
        'column_types': {c: str(t) for c, t in df.dtypes.items()},
        'numeric_columns': numeric_cols,
        'categorical_columns': categorical_cols,
        'datetime_columns': datetime_cols,
        'missing': {
            'count': missing_counts,
            'percent': missing_pct,
        },
        'numeric_summary': numeric_summary,
        'numeric_histograms': numeric_histograms,
        'categorical_summary': categorical_summary,
        'top_correlations': top_correlations,
    }


def preprocess(df: pd.DataFrame, strategy: str = 'mean', normalize: str | None = 'standard', select_k: int | None = None, task: str = 'classification', target: str | None = None):
    df = df.replace([np.inf, -np.inf], np.nan)
    numeric_cols = df.select_dtypes(include=['number']).columns.tolist()
    if numeric_cols:
        imputer = SimpleImputer(strategy=strategy)
        df[numeric_cols] = imputer.fit_transform(df[numeric_cols])

    categorical_cols = df.select_dtypes(include=['object', 'category']).columns.tolist()
    if target and target in categorical_cols:
        categorical_cols.remove(target)
    if categorical_cols:
        cat_imputer = SimpleImputer(strategy='most_frequent')
        df[categorical_cols] = cat_imputer.fit_transform(df[categorical_cols])

    X = df.drop(columns=[target]) if target and target in df.columns else df.copy()
    y = df[target] if target and target in df.columns else None

    # Automatic encoding for non-numeric features to make algorithms robust to text/categorical inputs.
    x_cat_cols = X.select_dtypes(include=['object', 'category']).columns.tolist()
    if x_cat_cols:
        X = pd.get_dummies(X, columns=x_cat_cols, drop_first=False)

    if normalize and not X.empty:
        scaler = StandardScaler() if normalize == 'standard' else MinMaxScaler()
        # recalculate numeric_cols from X (after dropping target)
        X_numeric_cols = X.select_dtypes(include=['number']).columns.tolist()
        if X_numeric_cols:
            X[X_numeric_cols] = scaler.fit_transform(X[X_numeric_cols])

    if task == 'regression' and y is not None:
        y = pd.to_numeric(y, errors='coerce')
        if y.isna().any():
            raise ValueError('Regression target must be numeric')

    if select_k and y is not None:
        score_func = f_classif if task == 'classification' else f_regression
        sel = SelectKBest(score_func=score_func, k=min(select_k, X.shape[1]))
        X_new = sel.fit_transform(X, y)
        return X_new, y
    return X, y
